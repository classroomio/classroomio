import { openAsBlob } from 'node:fs';

import { canAffordTranscription, chargeTranscriptionRun } from '@cio/core/services/transcription/transcription-minutes';
import {
  getAssetById,
  getJobStep,
  getMediaJobById,
  updateAsset,
  updateMediaJob,
  upsertJobStep,
  upsertMediaTranscript
} from '@cio/db/queries';
import { ZTranscribeAudioPayload, type TTranscribeAudioPayload } from '@cio/jobs/payloads/media';
import { isTranscriptionConfigured, normalizeWhisperLanguage } from '@cio/utils/functions';

import { env } from '../../config/env';
import {
  AssemblyAiError,
  assemblyAiCostCents,
  deleteAssemblyAiTranscript,
  assemblyAiWordsToSegments,
  parseAssemblyAiSpeechModels,
  submitAssemblyAiTranscript,
  waitForAssemblyAiTranscript,
  uploadAssemblyAiAudio,
  type TranscriptionSegment
} from '../../services/transcription/assemblyai';
import { segmentsToWebVtt } from '../../services/transcription/vtt';
import { ffprobeJson } from '../../utils/ffmpeg';
import {
  downloadObjectToTempFile,
  presignObjectUrl,
  safeUnlink,
  uploadBufferToBucket,
  videosBucket
} from '../../utils/storage';
import { errorMessage, throwIfCancelRequested } from '../../utils/cancel';
import { withHeartbeat } from '../../utils/heartbeat';
import { log } from '../../utils/logger';

const STEP_KEY = 'transcribe-audio';
const ASSEMBLYAI_SUBMIT_STEP_KEY = 'assemblyai-submit';
const DOMAIN = 'media';
const EXTRACT_STEP_KEY = 'extract-audio';
const PROBE_STEP_KEY = 'probe-metadata';
const UPLOAD_HEARTBEAT_INTERVAL_MS = 5 * 60 * 1000;

interface TranscribeResult {
  provider: 'assemblyai' | 'skipped';
  text: string;
  language?: string;
  durationSeconds?: number;
  costCents?: number;
}

interface ProviderTranscript {
  provider: 'assemblyai';
  transcriptId: string;
  model: string;
  language: string;
  durationSeconds: number;
  segments: TranscriptionSegment[];
  fullText: string;
  costCents: number;
}

interface ExtractedAudio {
  bucket: string;
  key: string;
}

async function mergeJobWarnings(mediaJobId: string, extra: string[]): Promise<void> {
  const job = await getMediaJobById(mediaJobId);
  const prior = job?.warnings ?? [];

  await updateMediaJob(mediaJobId, { warnings: [...prior, ...extra] });
}

async function readSubmittedTranscriptId(mediaJobId: string): Promise<string | null> {
  const step = await getJobStep(DOMAIN, mediaJobId, ASSEMBLYAI_SUBMIT_STEP_KEY);
  const result = step?.result as { transcriptId?: string } | null;

  return step?.status === 'completed' && result?.transcriptId ? result.transcriptId : null;
}

async function discardAssemblyAiTranscript(mediaJobId: string, apiKey: string, transcriptId: string): Promise<void> {
  try {
    await deleteAssemblyAiTranscript({ apiKey, baseUrl: env.ASSEMBLYAI_BASE_URL, transcriptId });
    log.info('transcribe-audio-assemblyai-deleted', { mediaJobId, transcriptId });
  } catch (error) {
    log.warn('transcribe-audio-assemblyai-delete-failed', { mediaJobId, transcriptId, error: errorMessage(error) });
  }
}

async function discardSubmittedTranscript(mediaJobId: string): Promise<void> {
  const apiKey = env.ASSEMBLYAI_API_KEY;
  const transcriptId = await readSubmittedTranscriptId(mediaJobId);

  if (!apiKey || !transcriptId) return;

  await discardAssemblyAiTranscript(mediaJobId, apiKey, transcriptId);
}

async function submitAudioToAssemblyAi(mediaJobId: string, apiKey: string, audio: ExtractedAudio): Promise<string> {
  const baseUrl = env.ASSEMBLYAI_BASE_URL;

  const downloadAndUpload = async (): Promise<string> => {
    let localPath: string | undefined;

    try {
      localPath = await downloadObjectToTempFile(audio.bucket, audio.key, 'assemblyai-input.mp3');
      const audioBlob = await openAsBlob(localPath);

      return await uploadAssemblyAiAudio({ apiKey, baseUrl, audio: audioBlob });
    } finally {
      await safeUnlink(localPath);
    }
  };

  const audioUrl = await withHeartbeat(
    downloadAndUpload,
    () => updateMediaJob(mediaJobId, {}),
    UPLOAD_HEARTBEAT_INTERVAL_MS,
    (error) => log.warn('transcribe-audio-heartbeat-failed', { mediaJobId, error: errorMessage(error) })
  );

  const speechModels = parseAssemblyAiSpeechModels(env.ASSEMBLYAI_SPEECH_MODELS);
  const transcriptId = await submitAssemblyAiTranscript({ apiKey, baseUrl, audioUrl, speechModels });

  await upsertJobStep({
    domain: DOMAIN,
    runId: mediaJobId,
    stepKey: ASSEMBLYAI_SUBMIT_STEP_KEY,
    status: 'completed',
    providerId: transcriptId,
    finishedAt: new Date().toISOString(),
    result: { transcriptId }
  });

  return transcriptId;
}

async function transcribeWithAssemblyAi(
  mediaJobId: string,
  apiKey: string,
  audio: ExtractedAudio
): Promise<ProviderTranscript> {
  const resumedTranscriptId = await readSubmittedTranscriptId(mediaJobId);
  const transcriptId = resumedTranscriptId ?? (await submitAudioToAssemblyAi(mediaJobId, apiKey, audio));
  log.info('transcribe-audio-assemblyai-submitted', {
    mediaJobId,
    transcriptId,
    resumed: Boolean(resumedTranscriptId)
  });

  try {
    const transcript = await waitForAssemblyAiTranscript({
      apiKey,
      baseUrl: env.ASSEMBLYAI_BASE_URL,
      transcriptId,
      onPoll: async () => {
        await throwIfCancelRequested(mediaJobId);
        await updateMediaJob(mediaJobId, {});
      }
    });

    const durationSeconds = transcript.audio_duration ?? 0;
    const segments = assemblyAiWordsToSegments(transcript.words ?? []);
    const fullText = transcript.text ?? segments.map((segment) => segment.text).join(' ');
    const [configuredModel] = parseAssemblyAiSpeechModels(env.ASSEMBLYAI_SPEECH_MODELS);
    const model = transcript.speech_model_used || configuredModel;
    const language = normalizeWhisperLanguage(transcript.language_code);
    const costCents = assemblyAiCostCents(durationSeconds);

    return { provider: 'assemblyai', transcriptId, model, language, durationSeconds, segments, fullText, costCents };
  } catch (error) {
    if (error instanceof AssemblyAiError && error.transcriptFailed) {
      await upsertJobStep({
        domain: DOMAIN,
        runId: mediaJobId,
        stepKey: ASSEMBLYAI_SUBMIT_STEP_KEY,
        status: 'failed',
        providerId: transcriptId,
        finishedAt: new Date().toISOString(),
        error: { code: 'ASSEMBLYAI_TRANSCRIPT_FAILED', message: error.message }
      });
      await discardAssemblyAiTranscript(mediaJobId, apiKey, transcriptId);
    }

    throw error;
  }
}

function positiveSeconds(value: unknown): number | null {
  const seconds = Number(value);

  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

async function storedDurationSeconds(
  mediaJobId: string,
  assetId: string,
  organizationId: string
): Promise<number | null> {
  const probeStep = await getJobStep(DOMAIN, mediaJobId, PROBE_STEP_KEY);
  const probeResult = probeStep?.result as { durationSeconds?: number } | null;
  const probed = positiveSeconds(probeResult?.durationSeconds);
  if (probed) return probed;

  const asset = await getAssetById(assetId, organizationId);

  return positiveSeconds(asset?.durationSeconds);
}

/**
 * Audio length as the file itself reports it, not as the uploader claimed. The minutes an upload will cost are checked
 * against this, so a client that finalizes a long video with a short duration cannot transcribe it for free.
 * @returns the measured seconds, or null when the file cannot be probed
 */
async function measureAudioSeconds(audio: ExtractedAudio): Promise<number | null> {
  try {
    const audioUrl = await presignObjectUrl(audio.bucket, audio.key);
    const probe = await ffprobeJson(audioUrl);
    const duration = Number(probe.format?.duration ?? 0);

    return Number.isFinite(duration) && duration > 0 ? duration : null;
  } catch (error) {
    log.warn('transcribe-audio-probe-failed', { error: errorMessage(error) });

    return null;
  }
}

async function refuseTranscription(mediaJobId: string, code: string, message: string): Promise<void> {
  await upsertJobStep({
    domain: DOMAIN,
    runId: mediaJobId,
    stepKey: STEP_KEY,
    status: 'failed',
    finishedAt: new Date().toISOString(),
    error: { code, message }
  });
  await updateMediaJob(mediaJobId, { status: 'failed', stage: 'failed', error: { code, message } });
}

async function isRequestedRun(mediaJobId: string): Promise<boolean> {
  const job = await getMediaJobById(mediaJobId);

  return job?.kind === 'transcription';
}

async function skipTranscription(mediaJobId: string, warning: string): Promise<void> {
  await upsertJobStep({
    domain: DOMAIN,
    runId: mediaJobId,
    stepKey: STEP_KEY,
    status: 'completed',
    finishedAt: new Date().toISOString(),
    result: { provider: 'skipped', text: '' }
  });
  await mergeJobWarnings(mediaJobId, [warning]);
  await updateMediaJob(mediaJobId, { status: 'completed', stage: 'done', progressPercent: 100 });
}

/**
 * Transcribes the extracted audio with AssemblyAI, then persists the VTT and the `media_transcript` row.
 * The worker uploads the audio to AssemblyAI, so AssemblyAI never needs to reach object storage.
 * Its transcript id is stored in the ledger so a retry resumes the same transcript instead of submitting (and
 * being billed for) it again. Once the transcript is saved, deletes it and the uploaded audio from AssemblyAI; a retry of a step that already
 * completed repeats the delete.
 * Charges the organization's transcription minutes once the VTT and transcript are saved, so a run that cannot save
 * never charges; a retry charges nothing more. A cancel request is ignored once the provider has returned.
 * A requested run (`kind = 'transcription'`) fails with `TRANSCRIPTION_MINUTES_EXHAUSTED` when the account lacks minutes
 * and with `TRANSCRIPTION_DURATION_UNKNOWN` when the video's length cannot be determined; an automatic pipeline run skips
 * with a warning instead. Skips cleanly when `ASSEMBLYAI_API_KEY` is unset.
 */
export async function processTranscribeAudio(rawData: unknown): Promise<TranscribeResult> {
  const payload: TTranscribeAudioPayload = ZTranscribeAudioPayload.parse(rawData);
  const { mediaJobId, assetId, actorContext } = payload;

  const existing = await getJobStep(DOMAIN, mediaJobId, STEP_KEY);
  if (existing?.status === 'completed' && existing.result) {
    log.info('transcribe-audio-skip', { mediaJobId, reason: 'ledger-completed' });
    await discardSubmittedTranscript(mediaJobId);

    return existing.result as unknown as TranscribeResult;
  }

  await throwIfCancelRequested(mediaJobId);
  await updateMediaJob(mediaJobId, { stage: 'transcribing', progressPercent: 90 });
  await upsertJobStep({
    domain: DOMAIN,
    runId: mediaJobId,
    stepKey: STEP_KEY,
    status: 'running',
    startedAt: new Date().toISOString(),
    attempt: (existing?.attempt ?? 0) + 1
  });

  try {
    const apiKey = env.ASSEMBLYAI_API_KEY;

    if (!isTranscriptionConfigured(env) || !apiKey) {
      await skipTranscription(mediaJobId, 'transcription-skipped-no-assemblyai-key');
      log.info('transcribe-audio-skipped', { mediaJobId, reason: 'no-assemblyai-key' });
      return { provider: 'skipped', text: '' };
    }

    const extractStep = await getJobStep(DOMAIN, mediaJobId, EXTRACT_STEP_KEY);
    const extractResult = extractStep?.result as { bucket?: string; key?: string; fileSizeBytes?: number } | null;

    if (!extractResult?.bucket || !extractResult?.key) {
      const message = 'extract-audio step missing or incomplete';
      log.error('transcribe-audio-failed', { mediaJobId, error: message });
      await upsertJobStep({
        domain: DOMAIN,
        runId: mediaJobId,
        stepKey: STEP_KEY,
        status: 'failed',
        finishedAt: new Date().toISOString(),
        error: { code: 'EXTRACT_AUDIO_MISSING', message }
      });
      throw new Error(message);
    }

    const audio: ExtractedAudio = { bucket: extractResult.bucket, key: extractResult.key };
    const measuredSeconds = await measureAudioSeconds(audio);
    const affordabilitySeconds =
      measuredSeconds ?? (await storedDurationSeconds(mediaJobId, assetId, actorContext.organizationId));
    const requested = await isRequestedRun(mediaJobId);

    if (!affordabilitySeconds) {
      const message =
        'The length of this video could not be determined, so its transcription minutes cannot be checked';
      log.info('transcribe-audio-skipped', { mediaJobId, reason: 'duration-unknown' });

      if (requested) {
        await refuseTranscription(mediaJobId, 'TRANSCRIPTION_DURATION_UNKNOWN', message);
      } else {
        await skipTranscription(mediaJobId, 'transcription-skipped-duration-unknown');
      }

      return { provider: 'skipped', text: '' };
    }

    if (measuredSeconds) {
      await updateAsset(assetId, actorContext.organizationId, { durationSeconds: Math.round(measuredSeconds) });
    }

    const affordable = await canAffordTranscription(actorContext.organizationId, affordabilitySeconds, mediaJobId);

    if (!affordable) {
      log.info('transcribe-audio-skipped', { mediaJobId, reason: 'no-minutes' });

      if (requested) {
        await refuseTranscription(
          mediaJobId,
          'TRANSCRIPTION_MINUTES_EXHAUSTED',
          'There are not enough transcription minutes left for this video. Buy more minutes in Settings > Video.'
        );
      } else {
        await skipTranscription(mediaJobId, 'transcription-skipped-no-minutes');
      }

      return { provider: 'skipped', text: '' };
    }

    const transcript = await transcribeWithAssemblyAi(mediaJobId, apiKey, audio);

    const vttKey = `transcripts/${assetId}/${mediaJobId}.vtt`;
    const bucket = videosBucket();
    const vttBody = segmentsToWebVtt(transcript.segments);

    await uploadBufferToBucket(
      bucket,
      vttKey,
      Buffer.from(vttBody, 'utf8'),
      'text/vtt; charset=utf-8',
      'private, max-age=0'
    );

    const jobRow = await getMediaJobById(mediaJobId);
    const priorCost = jobRow?.costCents ?? 0;
    const totalCostCents = priorCost + transcript.costCents;
    const durationSeconds = Math.round(transcript.durationSeconds);

    await upsertMediaTranscript({
      organizationId: actorContext.organizationId,
      assetId,
      mediaJobId,
      language: transcript.language,
      provider: transcript.provider,
      model: transcript.model,
      text: transcript.fullText,
      segments: transcript.segments,
      vttStorageKey: vttKey,
      vttBucket: bucket,
      durationSeconds,
      costCents: transcript.costCents
    });

    await chargeTranscriptionRun({
      mediaJobId,
      orgId: actorContext.organizationId,
      assetId,
      triggeredBy: actorContext.userId,
      durationSeconds: transcript.durationSeconds
    });

    const result: TranscribeResult = {
      provider: transcript.provider,
      text: transcript.fullText,
      language: transcript.language,
      durationSeconds: transcript.durationSeconds,
      costCents: transcript.costCents
    };

    await upsertJobStep({
      domain: DOMAIN,
      runId: mediaJobId,
      stepKey: STEP_KEY,
      status: 'completed',
      finishedAt: new Date().toISOString(),
      result: {
        provider: transcript.provider,
        language: transcript.language,
        segmentCount: transcript.segments.length,
        vttKey,
        costCents: transcript.costCents
      } as Record<string, unknown>,
      providerId: null
    });

    await updateMediaJob(mediaJobId, {
      status: 'completed',
      stage: 'done',
      progressPercent: 100,
      costCents: totalCostCents
    });

    log.info('transcribe-audio-done', {
      mediaJobId,
      provider: transcript.provider,
      language: transcript.language,
      segmentCount: transcript.segments.length
    });
    await discardAssemblyAiTranscript(mediaJobId, apiKey, transcript.transcriptId);

    return result;
  } catch (error) {
    log.error('transcribe-audio-failed', { mediaJobId, error: errorMessage(error) });
    await upsertJobStep({
      domain: DOMAIN,
      runId: mediaJobId,
      stepKey: STEP_KEY,
      status: 'failed',
      finishedAt: new Date().toISOString(),
      error: { code: 'TRANSCRIBE_FAILED', message: errorMessage(error) }
    });
    throw error;
  }
}

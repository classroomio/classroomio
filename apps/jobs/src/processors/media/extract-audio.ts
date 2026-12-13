import { mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';

import { getAssetById, getJobStep, updateMediaJob, upsertJobStep } from '@cio/db/queries';
import { ZExtractAudioPayload, type TExtractAudioPayload } from '@cio/jobs/payloads/media';

import {
  downloadObjectToTempFile,
  mediaBucket,
  objectExists,
  safeUnlink,
  uploadFileToBucket,
  videosBucket
} from '../../utils/storage';
import { downloadHlsPlaylistToTempFile, readHlsRenditions } from '../../utils/hls-source';
import { errorMessage, throwIfCancelRequested } from '../../utils/cancel';
import { LOCAL_INPUT_PROTOCOL_ARGS, ffmpegRun } from '../../utils/ffmpeg';
import { log } from '../../utils/logger';

const STEP_KEY = 'extract-audio';
const DOMAIN = 'media';

interface ExtractAudioResult {
  bucket: string;
  key: string;
  fileSizeBytes: number;
}

function transcodeToMp3(inputPath: string, outputPath: string): Promise<void> {
  return ffmpegRun([
    '-y',
    ...LOCAL_INPUT_PROTOCOL_ARGS,
    '-i',
    inputPath,
    '-vn',
    '-acodec',
    'libmp3lame',
    '-b:a',
    '32k',
    '-ac',
    '1',
    '-ar',
    '16000',
    '-f',
    'mp3',
    outputPath
  ]);
}

/**
 * Pick the first videos-bucket object that actually exists. HLS assets may
 * store a dedicated audio playlist, a legacy audio.m4a, or only muxed audio
 * inside a video rendition playlist.
 */
async function resolveTranscriptionSourceKey(assetId: string, payloadStorageKey: string): Promise<string> {
  const asset = await getAssetById(assetId);
  if (!asset) {
    throw new Error(`Asset ${assetId} not found`);
  }

  const candidates: string[] = [];
  const push = (key: string | null | undefined) => {
    if (key && !candidates.includes(key)) {
      candidates.push(key);
    }
  };

  push(asset.hlsAudioKey);
  push(payloadStorageKey);
  push(asset.storageKey);

  if (asset.hlsManifestKey) {
    const prefix = `${assetId}/`;
    push(`${prefix}audio/playlist.m3u8`);
    push(`${prefix}audio.m4a`);
    for (const rung of [...readHlsRenditions(asset.metadata)].reverse()) {
      push(`${prefix}${rung}/playlist.m3u8`);
    }
  }

  const bucket = videosBucket();
  for (const key of candidates) {
    if (await objectExists(bucket, key)) {
      log.info('extract-audio-source-resolved', { assetId, key });
      return key;
    }
  }

  throw new Error(`No transcription source object found for asset ${assetId} (tried ${candidates.join(', ')})`);
}

async function resolveAudioSourcePath(
  bucket: string,
  storageKey: string
): Promise<{ inputPath: string; tempDir?: string }> {
  if (storageKey.endsWith('.m3u8')) {
    return downloadHlsPlaylistToTempFile(bucket, storageKey);
  }

  return {
    inputPath: await downloadObjectToTempFile(bucket, storageKey, 'audio-source.bin')
  };
}

/**
 * Extract a 16 kHz mono MP3 (32 kbps) from the source video for Whisper (25 MB
 * API limit). The transcribe step reads the object from the media bucket.
 */
export async function processExtractAudio(rawData: unknown): Promise<ExtractAudioResult> {
  const payload: TExtractAudioPayload = ZExtractAudioPayload.parse(rawData);
  const { mediaJobId, assetId, storageKey } = payload;

  const existing = await getJobStep(DOMAIN, mediaJobId, STEP_KEY);
  if (existing?.status === 'completed' && existing.result) {
    log.info('extract-audio-skip', { mediaJobId, reason: 'ledger-completed' });
    return existing.result as unknown as ExtractAudioResult;
  }

  await throwIfCancelRequested(mediaJobId);
  await updateMediaJob(mediaJobId, { stage: 'extracting-audio', progressPercent: 70 });
  await upsertJobStep({
    domain: DOMAIN,
    runId: mediaJobId,
    stepKey: STEP_KEY,
    status: 'running',
    startedAt: new Date().toISOString(),
    attempt: (existing?.attempt ?? 0) + 1
  });

  let inputPath: string | undefined;
  let inputTempDir: string | undefined;
  let outputPath: string | undefined;
  try {
    const resolvedStorageKey = await resolveTranscriptionSourceKey(assetId, storageKey);
    const source = await resolveAudioSourcePath(videosBucket(), resolvedStorageKey);
    inputPath = source.inputPath;
    inputTempDir = source.tempDir;

    const dir = path.join(tmpdir(), 'cio-jobs', 'audio');
    await mkdir(dir, { recursive: true });
    outputPath = path.join(dir, `${mediaJobId}.mp3`);

    await throwIfCancelRequested(mediaJobId);
    await transcodeToMp3(inputPath, outputPath);

    const audioKey = `audio/${assetId}/${mediaJobId}.mp3`;
    await uploadFileToBucket(mediaBucket(), audioKey, outputPath, 'audio/mpeg', 'private, max-age=0');

    const fileStat = await stat(outputPath);
    const result: ExtractAudioResult = { bucket: mediaBucket(), key: audioKey, fileSizeBytes: fileStat.size };

    await upsertJobStep({
      domain: DOMAIN,
      runId: mediaJobId,
      stepKey: STEP_KEY,
      status: 'completed',
      finishedAt: new Date().toISOString(),
      result: result as unknown as Record<string, unknown>
    });

    await updateMediaJob(mediaJobId, { stage: 'audio-ready', progressPercent: 80 });
    log.info('extract-audio-done', { mediaJobId, audioKey });
    return result;
  } catch (error) {
    log.error('extract-audio-failed', { mediaJobId, error: errorMessage(error) });
    await upsertJobStep({
      domain: DOMAIN,
      runId: mediaJobId,
      stepKey: STEP_KEY,
      status: 'failed',
      finishedAt: new Date().toISOString(),
      error: { code: 'EXTRACT_AUDIO_FAILED', message: errorMessage(error) }
    });
    throw error;
  } finally {
    if (inputTempDir) {
      await rm(inputTempDir, { recursive: true, force: true }).catch(() => undefined);
    } else {
      await safeUnlink(inputPath);
    }
    await safeUnlink(outputPath);
  }
}

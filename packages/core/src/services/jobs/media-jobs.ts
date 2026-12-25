import { AppError, ErrorCodes } from '@cio/utils/errors';
import { getThumbnailSourceKey, isTranscriptionConfigured } from '@cio/utils/functions';
import { JOB_STATUS, type JobEnvelope, type JobStatus, suggestNextPollMs } from '@cio/jobs/status';
import {
  createMediaJob,
  getMediaJobById,
  listJobStepsByRun,
  listLatestMediaJobsByAsset,
  listMediaJobsByIds,
  requestMediaJobCancel,
  updateMediaJob,
  hasActiveMediaJobForAsset,
  getOrganizationTranscriptionEnabled,
  lockAssetMediaJobs
} from '@cio/db/queries';
import { db } from '@cio/db/drizzle';
import { getAssetById } from '@cio/db/queries/assets';
import {
  enqueueGenerateThumbnailOnly,
  enqueueLessonVideoPipeline,
  enqueueTranscriptionOnly,
  enqueueYoutubeCaptionsFetch,
  isRedisConfigured
} from '@cio/jobs';

import { logRedisUnavailableOnce } from '../../utils/redis/redis';
import { assertOrgThumbnailRegenerationEnabled } from '../organization/plan-features';
import { assertCanStartTranscription } from '../transcription/transcription-minutes';
import type { TMediaJob } from '@cio/db/types';

export interface StartTranscriptionOnlyMediaJobInput {
  organizationId: string;
  assetId: string;
  triggeredByProfileId: string | null;
}

/**
 * Manual transcription: new `media_job` + extract-audio → transcribe-audio only. The only way a video gets
 * transcribed: uploads are never transcribed on their own.
 * Requires a transcription provider key, an upload video asset, no other active media_job for the asset, transcription
 * turned on for the organization and enough transcription minutes for the video. Each run is charged when the provider
 * returns the transcript, so transcribing a video again charges again. Transcription never spins up a Fly machine, so
 * it isn't gated by an organization-wide cap — only HLS encoding is (see `media-hls.ts`).
 * @throws AppError 403 TRANSCRIPTION_DISABLED, 402 TRANSCRIPTION_MINUTES_EXHAUSTED, 409 when a job is running
 */
export async function startTranscriptionOnlyMediaJob(input: StartTranscriptionOnlyMediaJobInput): Promise<TMediaJob> {
  if (!isTranscriptionConfigured(process.env)) {
    throw new AppError('Transcription not configured', ErrorCodes.OPENAI_KEY_MISSING, 503);
  }

  const asset = await getAssetById(input.assetId);
  if (!asset || asset.organizationId !== input.organizationId) {
    throw new AppError('Asset not found', ErrorCodes.NOT_FOUND, 404);
  }

  // HLS uploads carry their pre-extracted audio in `hls_audio_key` and leave
  // `storage_key` null so lesson rendering doesn't sign the audio file as
  // the canonical video URL. Raw MP4 uploads continue to use `storage_key`.
  const transcriptionSourceKey = asset.hlsAudioKey ?? asset.storageKey;

  if (asset.kind !== 'video' || asset.provider !== 'upload' || !transcriptionSourceKey) {
    throw new AppError('Asset cannot be transcribed', ErrorCodes.ASSET_NOT_TRANSCRIBABLE, 400);
  }

  const job = await db.transaction(async (tx) => {
    await lockAssetMediaJobs(input.assetId, tx);

    const hasActive = await hasActiveMediaJobForAsset(input.assetId, input.organizationId, { dbClient: tx });
    if (hasActive) {
      throw new AppError('A media job is already running for this asset', ErrorCodes.CONFLICT, 409);
    }

    await assertCanStartTranscription(input.organizationId, asset.durationSeconds, tx);

    return createMediaJob(
      {
        organizationId: input.organizationId,
        assetId: input.assetId,
        triggeredByProfileId: input.triggeredByProfileId,
        kind: 'transcription',
        status: 'queued',
        stage: 'transcribing',
        progressPercent: 0,
        jobIds: { 'transcribe-audio': '' }
      },
      tx
    );
  });

  if (!isRedisConfigured()) {
    logRedisUnavailableOnce(
      'Redis not configured: transcription media job created but no BullMQ flow enqueued. ' +
        'Set REDIS_URL and run apps/jobs to process this job.'
    );
    return job;
  }

  try {
    const enqueueResult = await enqueueTranscriptionOnly({
      mediaJobId: job.id,
      assetId: input.assetId,
      storageKey: transcriptionSourceKey,
      actorContext: {
        userId: input.triggeredByProfileId,
        organizationId: input.organizationId
      }
    });

    const updated = await updateMediaJob(job.id, {
      rootJobId: enqueueResult.rootJobId,
      jobIds: enqueueResult.jobIds
    });

    return updated ?? job;
  } catch (error) {
    console.error('startTranscriptionOnlyMediaJob enqueue failed:', error);
    await updateMediaJob(job.id, {
      status: 'failed',
      stage: 'failed',
      error: {
        code: 'ENQUEUE_FAILED',
        message: error instanceof Error ? error.message : 'Failed to enqueue transcription job'
      }
    });

    throw new AppError(
      error instanceof Error ? error : 'Failed to enqueue transcription job',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

export interface StartThumbnailRegenInput {
  organizationId: string;
  assetId: string;
  triggeredByProfileId: string | null;
}

/**
 * Manual thumbnail regeneration: create a new `media_job` row and enqueue only
 * the `generate-thumbnail` step. Rejects with 403 UPGRADE_REQUIRED when the
 * organization's plan is below Growth, when the asset has no usable storage
 * key, or when another media job is already running for it. Thumbnailing
 * never spins up a Fly machine, so it isn't gated by an organization-wide cap.
 */
export async function startThumbnailRegenJob(input: StartThumbnailRegenInput): Promise<TMediaJob> {
  await assertOrgThumbnailRegenerationEnabled(input.organizationId);

  const asset = await getAssetById(input.assetId);
  if (!asset || asset.organizationId !== input.organizationId) {
    throw new AppError('Asset not found', ErrorCodes.NOT_FOUND, 404);
  }

  const sourceKey = getThumbnailSourceKey(asset);
  if (!sourceKey) {
    throw new AppError(
      'This video has no uploaded file to create thumbnails from',
      ErrorCodes.ASSET_NOT_THUMBNAILABLE,
      400
    );
  }

  const job = await db.transaction(async (tx) => {
    await lockAssetMediaJobs(input.assetId, tx);

    const hasActive = await hasActiveMediaJobForAsset(input.assetId, input.organizationId, { dbClient: tx });
    if (hasActive) {
      throw new AppError('A media job is already running for this asset', ErrorCodes.CONFLICT, 409);
    }

    return createMediaJob(
      {
        organizationId: input.organizationId,
        assetId: input.assetId,
        triggeredByProfileId: input.triggeredByProfileId,
        kind: 'thumbnail',
        status: 'queued',
        stage: 'thumbnailing',
        progressPercent: 0
      },
      tx
    );
  });

  if (!isRedisConfigured()) {
    logRedisUnavailableOnce(
      'Redis not configured: thumbnail regen media job created but no BullMQ flow enqueued. ' +
        'Set REDIS_URL and run apps/jobs to process this job.'
    );
    return job;
  }

  try {
    const enqueueResult = await enqueueGenerateThumbnailOnly({
      mediaJobId: job.id,
      assetId: input.assetId,
      storageKey: sourceKey,
      actorContext: {
        userId: input.triggeredByProfileId,
        organizationId: input.organizationId
      }
    });

    const updated = await updateMediaJob(job.id, {
      rootJobId: enqueueResult.rootJobId,
      jobIds: enqueueResult.jobIds
    });

    return updated ?? job;
  } catch (error) {
    console.error('startThumbnailRegenJob enqueue failed:', error);
    await updateMediaJob(job.id, {
      status: 'failed',
      stage: 'failed',
      error: {
        code: 'ENQUEUE_FAILED',
        message: error instanceof Error ? error.message : 'Failed to enqueue thumbnail job'
      }
    });

    throw new AppError(
      error instanceof Error ? error : 'Failed to enqueue thumbnail job',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

export interface StartMediaJobInput {
  organizationId: string;
  assetId: string;
  storageKey: string;
  triggeredByProfileId: string | null;
}

/**
 * How long a queued pipeline row with no recorded flow can sit before a retry resumes its submission
 * instead of waiting on the active-job guard. Rows are created in a transaction before their flow is
 * enqueued, so a worker interrupted in between leaves one with no root job id; a flow whose ids were
 * never recorded looks the same. While the row is still counted active (30 minutes), a retry after this
 * delay enqueues the pipeline again for the same row, after refreshing the row so only one caller resumes
 * it. The pipeline's job ids come from the row, so a flow that was enqueued but never recorded is not added a
 * second time. Older rows are treated as dead and a retry creates a new row instead.
 */
export const MEDIA_JOB_RESUME_AFTER_MS = 60_000;

export function isStaleUnsubmittedPipelineJob(job: {
  kind?: string | null;
  status?: string | null;
  rootJobId?: string | null;
  updatedAt?: string | null;
}): boolean {
  if (job.kind !== 'pipeline' || job.status !== 'queued' || job.rootJobId) return false;

  const updatedAtMs = job.updatedAt ? Date.parse(job.updatedAt) : Number.NaN;

  return !Number.isNaN(updatedAtMs) && Date.now() - updatedAtMs > MEDIA_JOB_RESUME_AFTER_MS;
}

/**
 * Create a `media_job` row (or resume a stale queued one whose flow was never recorded) and enqueue
 * the BullMQ flow. Falls back to a
 * persisted `queued` row with no BullMQ job id when Redis is unavailable so
 * the API returns a stable status envelope and a follow-up `start` worker
 * can pick it up later. The enqueue itself fails loudly (the DB row stays
 * around so an operator can replay it).
 *
 * The pipeline never transcribes: transcription is a separate run someone starts and pays for
 * (`startTranscriptionOnlyMediaJob`).
 *
 * The pipeline's probe/thumbnail legs start
 * immediately regardless of what else is running in the organization; only
 * its HLS encode leg is capped, and that cap is enforced inside the
 * `media-hls` dispatcher worker right before it starts a Fly machine.
 *
 * Still per-asset exclusive, same as thumbnail regen and transcription-only:
 * two concurrent attach/upload-completion calls for the same asset must not
 * both create a pipeline row and run probe/thumbnail/audio-extract twice.
 */
export async function startMediaJob(input: StartMediaJobInput): Promise<TMediaJob> {
  const job = await db.transaction(async (tx) => {
    await lockAssetMediaJobs(input.assetId, tx);

    const hasActive = await hasActiveMediaJobForAsset(input.assetId, input.organizationId, { dbClient: tx });
    if (hasActive) {
      const existingJobs = await listLatestMediaJobsByAsset(input.assetId, input.organizationId, tx);
      const resumableJob = existingJobs.find(isStaleUnsubmittedPipelineJob);
      if (!resumableJob) {
        throw new AppError('A media job is already running for this asset', ErrorCodes.CONFLICT, 409);
      }

      const claimedJob = await updateMediaJob(resumableJob.id, {}, tx);

      return claimedJob ?? resumableJob;
    }

    return createMediaJob(
      {
        organizationId: input.organizationId,
        assetId: input.assetId,
        triggeredByProfileId: input.triggeredByProfileId,
        status: 'queued',
        stage: 'queued',
        progressPercent: 0,
        jobIds: {}
      },
      tx
    );
  });

  if (!isRedisConfigured()) {
    logRedisUnavailableOnce(
      'Redis not configured: media job created but no BullMQ flow enqueued. ' +
        'Set REDIS_URL and run apps/jobs to process this job.'
    );
    return job;
  }

  try {
    const transcriptionEnabled =
      isTranscriptionConfigured(process.env) && (await getOrganizationTranscriptionEnabled(input.organizationId));

    const enqueueResult = await enqueueLessonVideoPipeline({
      mediaJobId: job.id,
      assetId: input.assetId,
      storageKey: input.storageKey,
      actorContext: {
        userId: input.triggeredByProfileId,
        organizationId: input.organizationId
      },
      withTranscription: transcriptionEnabled
    });

    const updated = await updateMediaJob(job.id, {
      rootJobId: enqueueResult.rootJobId,
      jobIds: enqueueResult.jobIds
    });

    return updated ?? job;
  } catch (error) {
    console.error('startMediaJob enqueue failed:', error);
    await updateMediaJob(job.id, {
      status: 'failed',
      stage: 'failed',
      error: {
        code: 'ENQUEUE_FAILED',
        message: error instanceof Error ? error.message : 'Failed to enqueue media job'
      }
    });

    throw new AppError(error instanceof Error ? error : 'Failed to enqueue media job', ErrorCodes.INTERNAL_ERROR, 500);
  }
}

export interface RestartMediaJobInput {
  organizationId: string;
  assetId: string;
  kind: TMediaJob['kind'];
  jobIds: Record<string, string> | null;
  triggeredByProfileId: string | null;
}

/**
 * Starts a fresh run of the same kind as an earlier `media_job` row, through
 * the same start function and guards as the original. Captions runs are not
 * restartable. Throws `AppError` when the asset is gone, has no source, or
 * already has an active run.
 */
export async function restartMediaJob(input: RestartMediaJobInput): Promise<TMediaJob> {
  const base = {
    organizationId: input.organizationId,
    assetId: input.assetId,
    triggeredByProfileId: input.triggeredByProfileId
  };

  if (input.kind === 'thumbnail') return startThumbnailRegenJob(base);
  if (input.kind === 'transcription') return startTranscriptionOnlyMediaJob(base);
  if (input.kind === 'captions') {
    throw new AppError('Captions runs cannot be restarted', ErrorCodes.VALIDATION_ERROR, 400);
  }

  const asset = await getAssetById(input.assetId);
  const sourceKey = asset && asset.organizationId === input.organizationId ? getThumbnailSourceKey(asset) : null;
  if (!sourceKey) {
    throw new AppError('Asset has no uploaded source to process', ErrorCodes.NOT_FOUND, 404);
  }

  return startMediaJob({ ...base, storageKey: sourceKey });
}

export interface GetMediaJobEnvelopeOptions {
  pollCount?: number;
}

function toEnvelope(job: TMediaJob, options: GetMediaJobEnvelopeOptions = {}): JobEnvelope {
  const status = job.status as JobStatus;
  const pollCount = options.pollCount ?? 0;

  return {
    job: {
      id: job.id,
      domain: 'media',
      status,
      stage: job.stage,
      transcriptionPlanned: Object.hasOwn(job.jobIds ?? {}, 'transcribe-audio'),
      progressPercent: job.progressPercent,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      result: job.result ?? null,
      error: job.error ?? null,
      warnings: job.warnings ?? [],
      cancelRequestedAt: job.cancelRequestedAt,
      attempt: job.attempt,
      maxAttempts: job.maxAttempts
    },
    events: [],
    nextPollMs: suggestNextPollMs(status, pollCount)
  };
}

export async function getMediaJobEnvelope(
  jobId: string,
  orgId: string,
  options: GetMediaJobEnvelopeOptions = {}
): Promise<JobEnvelope> {
  const job = await getMediaJobById(jobId, orgId);
  if (!job) {
    throw new AppError('Media job not found', ErrorCodes.NOT_FOUND, 404);
  }

  return toEnvelope(job, options);
}

export async function listMediaJobEnvelopes(jobIds: string[], orgId: string): Promise<Record<string, JobEnvelope>> {
  if (jobIds.length === 0) return {};

  const rows = await listMediaJobsByIds(jobIds, orgId);
  const map: Record<string, JobEnvelope> = {};
  for (const row of rows) {
    map[row.id] = toEnvelope(row);
  }

  return map;
}

export async function listMediaJobsForAssetEnvelopes(assetId: string, orgId: string): Promise<JobEnvelope[]> {
  const rows = await listLatestMediaJobsByAsset(assetId, orgId);
  return rows.map((row) => toEnvelope(row));
}

export async function cancelMediaJob(jobId: string, orgId: string): Promise<JobEnvelope> {
  const job = await getMediaJobById(jobId, orgId);
  if (!job) {
    throw new AppError('Media job not found', ErrorCodes.NOT_FOUND, 404);
  }

  if (job.status === JOB_STATUS.completed || job.status === JOB_STATUS.failed || job.status === JOB_STATUS.canceled) {
    return toEnvelope(job);
  }

  const updated = await requestMediaJobCancel(jobId, orgId);
  return toEnvelope(updated ?? job);
}

export async function getMediaJobSteps(jobId: string, orgId: string) {
  const job = await getMediaJobById(jobId, orgId);
  if (!job) {
    throw new AppError('Media job not found', ErrorCodes.NOT_FOUND, 404);
  }

  return listJobStepsByRun('media', jobId);
}

export interface StartYoutubeCaptionsJobInput {
  organizationId: string;
  assetId: string;
  /** Billed for the provider call, so a real profile is required. */
  triggeredByProfileId: string;
  /** Course to attribute the spend to; `null` when the asset is not attached to one yet. */
  courseId?: string | null;
  youtubeVideoId: string;
  canonicalUrl: string;
  preferredLanguages?: string[];
}

/**
 * Create a `media_job` row and enqueue a YouTube captions fetch job.
 * Called when a teacher or the lesson transcript flow requests YouTube captions.
 * No-ops gracefully when Redis or the provider key is missing.
 */
export async function startYoutubeCaptionsJob(input: StartYoutubeCaptionsJobInput): Promise<TMediaJob> {
  // Pre-enqueue guard. The BullMQ job id is deterministic on asset + language,
  // so a duplicate enqueue is silently dropped — but the `media_job` row would
  // already have been written and would then never be processed. Callers that
  // retry (a lesson transcript re-asked before captions land) would leave a
  // trail of orphan `queued` rows. Only caption jobs run for a YouTube asset,
  // so the helper's lack of a domain filter cannot block an unrelated job here.
  const hasActive = await hasActiveMediaJobForAsset(input.assetId, input.organizationId);
  if (hasActive) {
    const latestJobs = await listLatestMediaJobsByAsset(input.assetId, input.organizationId);
    const activeJob = latestJobs.find((row) => row.status === 'queued' || row.status === 'running');

    if (activeJob) {
      return activeJob;
    }
  }

  const job = await createMediaJob({
    organizationId: input.organizationId,
    assetId: input.assetId,
    triggeredByProfileId: input.triggeredByProfileId,
    kind: 'captions',
    status: 'queued',
    stage: 'queued',
    progressPercent: 0
  });

  if (!isRedisConfigured()) {
    logRedisUnavailableOnce('Redis not configured: YouTube captions job cannot be processed.');
    const failedJob = await updateMediaJob(job.id, {
      status: 'failed',
      stage: 'failed',
      error: { code: 'REDIS_UNAVAILABLE', message: 'Redis not configured; captions job cannot run' }
    });

    return failedJob ?? { ...job, status: 'failed', stage: 'failed' };
  }

  try {
    await enqueueYoutubeCaptionsFetch({
      mediaJobId: job.id,
      assetId: input.assetId,
      organizationId: input.organizationId,
      triggeredByProfileId: input.triggeredByProfileId,
      courseId: input.courseId ?? null,
      youtubeVideoId: input.youtubeVideoId,
      canonicalUrl: input.canonicalUrl,
      preferredLanguages: input.preferredLanguages
    });

    return job;
  } catch (error) {
    console.error('startYoutubeCaptionsJob enqueue failed:', error);
    await updateMediaJob(job.id, {
      status: 'failed',
      stage: 'failed',
      error: {
        code: 'ENQUEUE_FAILED',
        message: error instanceof Error ? error.message : 'Failed to enqueue YouTube captions job'
      }
    });

    throw new AppError(
      error instanceof Error ? error : 'Failed to enqueue YouTube captions job',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

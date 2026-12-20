import { AppError, ErrorCodes } from '@api/utils/errors';
import { JOB_STATUS, type JobEnvelope, type JobStatus, suggestNextPollMs } from '@cio/jobs/status';
import {
  createMediaJob,
  getMediaJobById,
  listJobStepsByRun,
  listLatestMediaJobsByAsset,
  listMediaJobsByIds,
  requestMediaJobCancel,
  updateMediaJob,
  hasActiveMediaJobForAsset
} from '@cio/db/queries';
import { getAssetById } from '@cio/db/queries/assets';
import { isTranscriptionConfigured } from '@cio/utils/functions';
import { enqueueLessonVideoPipeline, enqueueTranscriptionOnly, isRedisConfigured } from '@cio/jobs';

import { logRedisUnavailableOnce } from '@cio/core/utils/redis/redis';
import { startTranscriptionOnlyMediaJob, startYoutubeCaptionsJob } from '@cio/core/services/jobs/media-jobs';
import type { TMediaJob } from '@db/types';

export {
  startMediaJob,
  startThumbnailRegenJob,
  startTranscriptionOnlyMediaJob,
  type StartThumbnailRegenInput
} from '@cio/core/services/jobs/media-jobs';

export interface StartTranscriptionOnlyMediaJobInput {
  organizationId: string;
  assetId: string;
  triggeredByProfileId: string | null;
}

/** Uploads go to AssemblyAI; YouTube embeds go to the caption provider. */
export async function startAssetTranscriptJob(input: StartTranscriptionOnlyMediaJobInput): Promise<TMediaJob> {
  const asset = await getAssetById(input.assetId);
  if (!asset || asset.organizationId !== input.organizationId) {
    throw new AppError('Asset not found', ErrorCodes.NOT_FOUND, 404);
  }

  if (asset.kind !== 'video' || asset.provider !== 'youtube') {
    return startTranscriptionOnlyMediaJob(input);
  }

  if (!input.triggeredByProfileId) {
    throw new AppError('A signed-in profile is required to fetch captions', ErrorCodes.UNAUTHORIZED, 401);
  }

  const youtubeVideoId = (asset.metadata as { videoId?: string } | undefined)?.videoId;
  if (!youtubeVideoId || !asset.sourceUrl) {
    throw new AppError('Asset cannot be transcribed', ErrorCodes.ASSET_NOT_TRANSCRIBABLE, 400);
  }

  return startYoutubeCaptionsJob({
    organizationId: input.organizationId,
    assetId: input.assetId,
    triggeredByProfileId: input.triggeredByProfileId,
    youtubeVideoId,
    canonicalUrl: asset.sourceUrl
  });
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

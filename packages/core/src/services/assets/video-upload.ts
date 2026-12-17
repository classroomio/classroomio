import type { TAsset } from '@cio/db/types';
import { getAssetById, markAssetUploadComplete, removeAssetMetadataKey } from '@cio/db/queries/assets';
import { listLatestMediaJobsByAsset } from '@cio/db/queries';
import { enqueueHlsEncode, isMediaJobAdmissionPending, isRedisConfigured } from '@cio/jobs';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { isTranscriptionConfigured } from '@cio/utils/functions';

import { getUploadLimits } from '../../config/upload-limits';
import { deleteVideoObject, headVideoObject } from '../../utils/s3';
import { isStaleUnsubmittedPipelineJob, startMediaJob } from '../jobs/media-jobs';
import { enqueueMediaPostProcessingForAsset } from './assets';

/** The `assets.metadata` key that marks a video still being imported from a link. */
export const VIDEO_IMPORT_METADATA_KEY = 'import';

export type TVideoProcessingStage = 'media' | 'hls';

export type TCompletedVideoUpload = {
  assetId: string;
  storageKey: string;
  unacceptedStages: TVideoProcessingStage[];
};

/** Names the processing stages that could not be queued, for an error message. */
export function describeUnacceptedVideoStages(stages: TVideoProcessingStage[]): string {
  const labels = stages.map((stage) => (stage === 'media' ? 'media processing' : 'adaptive-bitrate encoding'));
  if (labels.length <= 1) return labels.join('');

  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

/**
 * How a completed upload's media job is started: `immediate` starts it on this call, while `queued` leaves it
 * to the background admission job. Only HLS encoding is capped per organization.
 */
export type TMediaJobAdmission = 'immediate' | 'queued';

/**
 * Confirms a reserved video's bytes are in storage, records its key, and queues probing, thumbnails,
 * transcription and the HLS encode. A video completed earlier returns its key, and its processing is
 * queued again only when it never was. Stages that could not be queued are reported in `unacceptedStages`
 * and stay retryable through another completion call. Once every stage of an imported video is queued, its
 * import marker is removed, which ends the import. The marker stays while the media job's submission is unconfirmed,
 * so the stale-import sweep can check it later.
 * @throws AppError 404 when the asset is not in the organization, 400 when it is not an uploaded video,
 * 409 when no file was uploaded or it is still being imported, and 413 when the file is over the upload limit.
 */
export async function completeVideoUpload(
  orgId: string,
  actorId: string | null,
  assetId: string,
  admission: TMediaJobAdmission
): Promise<TCompletedVideoUpload> {
  const asset = await getAssetById(assetId, orgId);
  if (!asset) {
    throw new AppError('Asset not found', ErrorCodes.NOT_FOUND, 404);
  }

  if (asset.kind !== 'video' || asset.provider !== 'upload') {
    throw new AppError('Asset is not an uploaded video', ErrorCodes.VALIDATION_ERROR, 400);
  }

  if (asset.storageKey) {
    const unacceptedStages = await queueMissingWork(
      orgId,
      actorId,
      { ...asset, storageKey: asset.storageKey },
      admission
    );

    if (unacceptedStages.length === 0 && isImporting(asset.metadata)) {
      const isUnconfirmed = await isPipelineSubmissionUnconfirmed(orgId, assetId);
      if (!isUnconfirmed) await removeAssetMetadataKey(assetId, orgId, VIDEO_IMPORT_METADATA_KEY);
    }

    return { assetId, storageKey: asset.storageKey, unacceptedStages };
  }

  if (isImporting(asset.metadata)) {
    throw new AppError(
      'This video is still being imported from its link. Try again once the download finishes.',
      ErrorCodes.VALIDATION_ERROR,
      409
    );
  }

  const storageKey = await findUploadedObjectKey(assetId);
  if (!storageKey) {
    throw new AppError(
      'No uploaded file found for this asset. Send the bytes to its uploadUrl first.',
      ErrorCodes.VALIDATION_ERROR,
      409
    );
  }

  const completed = await markAssetUploadComplete(assetId, orgId, storageKey);
  if (!completed) {
    const winner = await getAssetById(assetId, orgId);
    if (!winner?.storageKey) {
      throw new AppError('Asset upload could not be completed', ErrorCodes.CONFLICT, 409);
    }

    const unacceptedStages = await queueMissingWork(
      orgId,
      actorId,
      { ...winner, storageKey: winner.storageKey },
      admission
    );

    return { assetId, storageKey: winner.storageKey, unacceptedStages };
  }

  const unacceptedStages = await queuePostUploadWork(
    orgId,
    actorId,
    assetId,
    storageKey,
    admission,
    shouldQueueHls(completed.hlsStatus)
  );

  return { assetId, storageKey, unacceptedStages };
}

/**
 * Queues whatever an earlier call that recorded this upload did not: it may have been cut off before or
 * between the media job and the HLS encode. An encode not yet started is queued again even when the media
 * job exists; its job id drops a duplicate.
 */
async function queueMissingWork(
  orgId: string,
  actorId: string | null,
  asset: Pick<TAsset, 'id' | 'hlsStatus'> & { storageKey: string },
  admission: TMediaJobAdmission
): Promise<TVideoProcessingStage[]> {
  const { id: assetId, storageKey } = asset;

  if (!(await hasMediaJob(orgId, assetId))) {
    const queueHls = shouldQueueHls(asset.hlsStatus);
    return queuePostUploadWork(orgId, actorId, assetId, storageKey, admission, queueHls);
  }

  if (asset.hlsStatus != null && shouldQueueHls(asset.hlsStatus)) {
    if (!isRedisConfigured()) return ['hls'];

    const admitted = await queueHlsEncode(orgId, actorId, assetId, storageKey);

    return admitted ? [] : ['hls'];
  }

  return [];
}

function shouldQueueHls(hlsStatus: string | null | undefined): boolean {
  return hlsStatus == null || hlsStatus === 'none' || hlsStatus === 'pending';
}

async function isPipelineAdmissionWaiting(assetId: string): Promise<boolean> {
  return isRedisConfigured() && (await isMediaJobAdmissionPending(assetId, 'pipeline'));
}

function isFailedEnqueueAttempt(job: { status?: string; error?: unknown }): boolean {
  if (job.status !== 'failed' || !job.error || typeof job.error !== 'object') return false;

  return (job.error as { code?: unknown }).code === 'ENQUEUE_FAILED';
}

/**
 * True when the asset has a full-pipeline media job or one is waiting to be admitted. The wait is checked
 * first: an admission that finishes between the two checks has already created the job the second one finds.
 * Thumbnail-only and transcription-only jobs do not count, a job that failed while enqueueing was never
 * accepted, and a stale queued pipeline row with no recorded flow is resumed by a retry, so none of
 * those counts as pipeline work.
 */
async function hasMediaJob(orgId: string, assetId: string): Promise<boolean> {
  if (await isPipelineAdmissionWaiting(assetId)) return true;

  const existingJobs = await listLatestMediaJobsByAsset(assetId, orgId);

  return existingJobs.some(
    (job) => job.kind === 'pipeline' && !isFailedEnqueueAttempt(job) && !isStaleUnsubmittedPipelineJob(job)
  );
}

/**
 * True when the asset's pipeline job row has no recorded flow and no admission job is left to submit it, which is
 * how a caller that stopped between creating the row and submitting it leaves things.
 */
async function isPipelineSubmissionUnconfirmed(orgId: string, assetId: string): Promise<boolean> {
  if (await isPipelineAdmissionWaiting(assetId)) return false;

  const jobs = await listLatestMediaJobsByAsset(assetId, orgId);

  return jobs.some((job) => job.kind === 'pipeline' && job.status === 'queued' && !job.rootJobId);
}

function isImporting(metadata: unknown): boolean {
  return typeof metadata === 'object' && metadata !== null && VIDEO_IMPORT_METADATA_KEY in metadata;
}

/** Extensions `POST /assets` can write, in the order they are checked. */
const SOURCE_EXTENSIONS = ['mp4', 'mov', 'avi', 'mkv'] as const;

async function findUploadedObjectKey(assetId: string): Promise<string | null> {
  for (const extension of SOURCE_EXTENSIONS) {
    const key = `${assetId}/source.${extension}`;
    const head = await headVideoObject(key);

    if (!head.exists || head.byteSize === 0) {
      continue;
    }

    await assertUploadWithinLimit(key, head.byteSize);

    return key;
  }

  return null;
}

/**
 * The presigned URL signs the declared size, so an oversized object should not
 * be reachable. Enforced again on the real bytes because the limit protects
 * storage and encode cost, and the object is dropped so it cannot be retried.
 */
async function assertUploadWithinLimit(key: string, byteSize: number): Promise<void> {
  const maxBytes = getUploadLimits().videoBytes;
  if (byteSize <= maxBytes) {
    return;
  }

  await deleteVideoObject(key).catch((error) => {
    console.error('Failed to delete oversized upload', { key, error });
  });

  throw new AppError(
    `Uploaded file exceeds the maximum of ${Math.round(maxBytes / 1024 / 1024)}MB`,
    ErrorCodes.VALIDATION_ERROR,
    413
  );
}

/**
 * Probe, thumbnail and transcription run on the worker; the HLS ladder runs on
 * the encoder. A queue outage must not fail the completion, and the asset's
 * `hls_status` records where it got to. Stages that could not be queued are
 * returned so the caller can retry them.
 */
async function queuePostUploadWork(
  orgId: string,
  actorId: string | null,
  assetId: string,
  storageKey: string,
  admission: TMediaJobAdmission,
  queueHls: boolean
): Promise<TVideoProcessingStage[]> {
  if (!isRedisConfigured()) {
    console.warn('Redis not configured: uploaded video will not be processed', { assetId });
    return queueHls ? ['media', 'hls'] : ['media'];
  }

  const mediaJob = { organizationId: orgId, assetId, storageKey, triggeredByProfileId: actorId };
  const unacceptedStages: TVideoProcessingStage[] = [];

  if (admission === 'queued') {
    const admitted = await enqueueMediaPostProcessingForAsset(mediaJob);
    if (!admitted) unacceptedStages.push('media');
  } else {
    const admitted = await startMediaJobNow(mediaJob);
    if (!admitted) unacceptedStages.push('media');
  }

  if (queueHls) {
    const admitted = await queueHlsEncode(orgId, actorId, assetId, storageKey);
    if (!admitted) unacceptedStages.push('hls');
  }

  return unacceptedStages;
}

async function queueHlsEncode(
  orgId: string,
  actorId: string | null,
  assetId: string,
  storageKey: string
): Promise<boolean> {
  try {
    await enqueueHlsEncode({
      assetId,
      storageKey,
      actorContext: { userId: actorId, organizationId: orgId }
    });

    return true;
  } catch (error) {
    console.error('Failed to queue HLS encode', { assetId, error });

    return false;
  }
}

async function startMediaJobNow(
  mediaJob: Omit<Parameters<typeof startMediaJob>[0], 'withTranscription'>
): Promise<boolean> {
  const withTranscription = isTranscriptionConfigured(process.env);

  try {
    await startMediaJob({ ...mediaJob, withTranscription });

    return true;
  } catch (error) {
    console.error('Failed to queue media post-processing', { assetId: mediaJob.assetId, error });

    return false;
  }
}

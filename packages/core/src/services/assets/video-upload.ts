import type { TAsset } from '@cio/db/types';
import { getAssetById, markAssetUploadComplete, setAssetHlsStatus } from '@cio/db/queries/assets';
import { listLatestMediaJobsByAsset } from '@cio/db/queries';
import { enqueueHlsEncode, isMediaJobAdmissionPending, isRedisConfigured } from '@cio/jobs';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { isTranscriptionConfigured } from '@cio/utils/functions';

import { getUploadLimits } from '../../config/upload-limits';
import { deleteVideoObject, headVideoObject } from '../../utils/s3';
import { startMediaJob } from '../jobs/media-jobs';
import { enqueueMediaPostProcessingForAsset } from './assets';

/** The `assets.metadata` key that marks a video still being imported from a link. */
export const VIDEO_IMPORT_METADATA_KEY = 'import';

export type TCompletedVideoUpload = { assetId: string; storageKey: string };

/**
 * What happens when the organization is already processing another video, since only one media job runs
 * per organization: `immediate` rejects with 429, `queued` waits for its turn in the background.
 */
export type TMediaJobAdmission = 'immediate' | 'queued';

/**
 * Confirms a reserved video's bytes are in storage, records its key, and queues probing, thumbnails,
 * transcription and the HLS encode. A video completed earlier returns its key, and its processing is
 * queued again only when it never was.
 * @throws AppError 404 when the asset is not in the organization, 400 when it is not an uploaded video,
 * 409 when no file was uploaded, 413 when the file is over the upload limit, and 429
 * `ORG_MEDIA_JOB_LIMIT_REACHED` with `immediate` admission. After a 429 the upload stays recorded, so a
 * repeated call picks it up.
 */
export async function completeVideoUpload(
  orgId: string,
  actorId: string,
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
    await queueMissingWork(orgId, actorId, { ...asset, storageKey: asset.storageKey }, admission);

    return { assetId, storageKey: asset.storageKey };
  }

  const storageKey = await findUploadedObjectKey(assetId);
  if (!storageKey) {
    const message = isImporting(asset.metadata)
      ? 'This video is still being imported from its link. Try again once the download finishes.'
      : 'No uploaded file found for this asset. Send the bytes to its uploadUrl first.';

    throw new AppError(message, ErrorCodes.VALIDATION_ERROR, 409);
  }

  const completed = await markAssetUploadComplete(assetId, orgId, storageKey);
  if (!completed) {
    const winner = await getAssetById(assetId, orgId);
    if (!winner?.storageKey) {
      throw new AppError('Asset upload could not be completed', ErrorCodes.CONFLICT, 409);
    }

    await queueMissingWork(orgId, actorId, { ...winner, storageKey: winner.storageKey }, admission);

    return { assetId, storageKey: winner.storageKey };
  }

  await queuePostUploadWork(orgId, actorId, assetId, storageKey, admission);

  return { assetId, storageKey };
}

/**
 * Queues whatever an earlier call that recorded this upload did not: it may have been rejected by the
 * per-organization limit, or cut off before or between the media job and the HLS encode. An encode still
 * `pending` is queued again even when the media job exists; its job id drops a duplicate.
 */
async function queueMissingWork(
  orgId: string,
  actorId: string,
  asset: Pick<TAsset, 'id' | 'hlsStatus'> & { storageKey: string },
  admission: TMediaJobAdmission
): Promise<void> {
  const { id: assetId, storageKey } = asset;

  if (!(await hasMediaJob(orgId, assetId))) {
    await queuePostUploadWork(orgId, actorId, assetId, storageKey, admission);
    return;
  }

  if (asset.hlsStatus === 'pending' && isRedisConfigured()) {
    await queueHlsEncode(orgId, actorId, assetId, storageKey);
  }
}

/**
 * True when the asset has a media job or one is waiting to be admitted. The wait is checked first: an admission
 * that finishes between the two checks has already created the job the second one finds.
 */
async function hasMediaJob(orgId: string, assetId: string): Promise<boolean> {
  const isWaiting = isRedisConfigured() && (await isMediaJobAdmissionPending(assetId));
  if (isWaiting) return true;

  const existingJobs = await listLatestMediaJobsByAsset(assetId, orgId);

  return existingJobs.length > 0;
}

function isOrgMediaJobLimitError(error: unknown): boolean {
  return error instanceof AppError && error.code === ErrorCodes.ORG_MEDIA_JOB_LIMIT_REACHED;
}

function isImporting(metadata: unknown): boolean {
  return typeof metadata === 'object' && metadata !== null && VIDEO_IMPORT_METADATA_KEY in metadata;
}

/** Extensions `POST /assets` and a link import can write, in the order they are checked. */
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
 * `hls_status` records where it got to. Only the per-organization limit is
 * reported, and only with `immediate` admission.
 */
async function queuePostUploadWork(
  orgId: string,
  actorId: string,
  assetId: string,
  storageKey: string,
  admission: TMediaJobAdmission
): Promise<void> {
  if (!isRedisConfigured()) {
    console.warn('Redis not configured: uploaded video will not be processed', { assetId });
    return;
  }

  const mediaJob = { organizationId: orgId, assetId, storageKey, triggeredByProfileId: actorId };

  if (admission === 'queued') {
    await enqueueMediaPostProcessingForAsset(mediaJob);
  } else {
    await startMediaJobNow(mediaJob);
  }

  await queueHlsEncode(orgId, actorId, assetId, storageKey);
}

async function queueHlsEncode(orgId: string, actorId: string, assetId: string, storageKey: string): Promise<void> {
  try {
    await enqueueHlsEncode({
      assetId,
      storageKey,
      actorContext: { userId: actorId, organizationId: orgId }
    });
  } catch (error) {
    console.error('Failed to queue HLS encode', { assetId, error });
    await setAssetHlsStatus(assetId, orgId, 'failed').catch(() => undefined);
  }
}

async function startMediaJobNow(
  mediaJob: Omit<Parameters<typeof startMediaJob>[0], 'withTranscription'>
): Promise<void> {
  const withTranscription = isTranscriptionConfigured(process.env);

  try {
    await startMediaJob({ ...mediaJob, withTranscription });
  } catch (error) {
    if (isOrgMediaJobLimitError(error)) throw error;

    console.error('Failed to queue media post-processing', { assetId: mediaJob.assetId, error });
  }
}

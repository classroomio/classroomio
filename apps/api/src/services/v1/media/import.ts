import { randomUUID } from 'node:crypto';

import type { TAsset } from '@cio/db/types';
import type { TPublicApiImportVideo, TPublicApiImportVideoResponse } from '@cio/utils/validation/public-api';

import { db, type DbOrTxClient } from '@cio/db/drizzle';
import {
  countPendingVideoImports,
  createHlsAssetPlaceholder,
  lockOrgVideoImports,
  mergeAssetMetadata,
  touchPendingVideoImportBySource
} from '@cio/db/queries/assets';
import { enqueueVideoImport, isRedisConfigured, isVideoImportJobLive } from '@cio/jobs';
import {
  buildVideoImportMetadata,
  hashVideoImportSource,
  MAX_PENDING_VIDEO_IMPORTS,
  probeVideoImportSource,
  readImportMetadata,
  readVideoImportHost,
  resolveVideoImportSource
} from '@cio/core/services/assets/video-import';
import { VIDEO_IMPORT_METADATA_KEY } from '@cio/core/services/assets/video-upload';
import { assertAutomationActor } from '@api/services/v1/shared';
import { AppError, ErrorCodes } from '@api/utils/errors';

const DEFAULT_TITLE = 'video.mp4';

async function assertImportCapacity(orgId: string, dbClient?: DbOrTxClient): Promise<void> {
  const pendingImports = await countPendingVideoImports(orgId, dbClient);
  if (pendingImports < MAX_PENDING_VIDEO_IMPORTS) return;

  throw new AppError(
    `The organization already has ${MAX_PENDING_VIDEO_IMPORTS} video imports running. Try again when one finishes.`,
    ErrorCodes.IMPORT_LIMIT_REACHED,
    429
  );
}

/**
 * Imports a video into the media library from a link. The link is checked first, so a sign-in page,
 * an unshared Drive file or an oversized file is reported now; the download itself runs in the
 * background, and a download that fails later removes the asset. The limit is checked before the link, so a
 * full organization is refused quickly, and again under a lock when the asset is reserved. Asking again for a
 * link whose import is unfinished returns that import, so a caller that lost the response can repeat the call.
 * A failed queue attempt leaves the reserved import in place so a repeated call queues it again; the stale
 * import sweep removes it after three hours if no call succeeds.
 * @throws AppError 422 when the link is not allowed, unreachable or not a video, 413 when it is over
 * the size limit, 429 when the organization already has the maximum number of imports running, 503
 * when the job queue is not configured or unavailable.
 */
export async function importPublicApiVideoService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiImportVideo
): Promise<TPublicApiImportVideoResponse> {
  assertAutomationActor(actorId);

  if (!isRedisConfigured()) {
    throw new AppError(
      'Video imports need the background job queue, which is not configured',
      ErrorCodes.INTERNAL_ERROR,
      503
    );
  }

  const sourceUrl = resolveVideoImportSource(payload.url);
  const sourceHash = hashVideoImportSource(sourceUrl);
  const alreadyPending = await db.transaction(async (tx) => {
    await lockOrgVideoImports(orgId, tx);

    return touchPendingVideoImportBySource(orgId, sourceHash, tx);
  });

  if (alreadyPending) {
    await queuePendingImport(alreadyPending, orgId, actorId, sourceUrl);

    return toImportResponse(alreadyPending);
  }

  await assertImportCapacity(orgId);

  const source = await probeVideoImportSource(sourceUrl);
  const title = payload.title ?? source.fileName ?? DEFAULT_TITLE;
  const metadata = buildVideoImportMetadata(sourceUrl);

  let racedPending: TAsset | null = null;

  const asset = await db.transaction(async (tx) => {
    await lockOrgVideoImports(orgId, tx);

    const pending = await touchPendingVideoImportBySource(orgId, sourceHash, tx);
    if (pending) {
      racedPending = pending;

      return pending;
    }

    await assertImportCapacity(orgId, tx);

    return createHlsAssetPlaceholder(
      {
        organizationId: orgId,
        createdByProfileId: actorId,
        title,
        byteSize: source.byteSize,
        mimeType: source.mimeType,
        metadata
      },
      tx
    );
  });

  if (racedPending) {
    await queuePendingImport(racedPending, orgId, actorId, sourceUrl);

    return toImportResponse(racedPending);
  }

  const attemptId = randomUUID();
  const importMetadata = metadata[VIDEO_IMPORT_METADATA_KEY];

  await mergeAssetMetadata(asset.id, orgId, {
    [VIDEO_IMPORT_METADATA_KEY]: { ...importMetadata, attemptId }
  });
  await queueDownload(asset.id, orgId, actorId, sourceUrl, attemptId);

  return toImportResponse(asset);
}

/**
 * Queues an unfinished import again under a fresh generation when no job for it is live, so the
 * previous attempt's final-failure cleanup can no longer delete this acceptance. A live job keeps
 * its generation and the duplicate enqueue is dropped by its deterministic job id.
 */
async function queuePendingImport(pending: TAsset, orgId: string, actorId: string, sourceUrl: string): Promise<void> {
  const isLive = await isVideoImportJobLive(pending.id).catch(() => false);
  let attemptId = readImportMetadata(pending.metadata)?.attemptId;

  if (!isLive) {
    attemptId = randomUUID();

    const importMetadata =
      readImportMetadata(pending.metadata) ?? buildVideoImportMetadata(sourceUrl)[VIDEO_IMPORT_METADATA_KEY];

    await db.transaction(async (tx) => {
      await lockOrgVideoImports(orgId, tx);
      await mergeAssetMetadata(
        pending.id,
        orgId,
        {
          [VIDEO_IMPORT_METADATA_KEY]: { ...importMetadata, attemptId }
        },
        tx
      );
    });
  }

  await queueDownload(pending.id, orgId, actorId, sourceUrl, attemptId);
}

/** Queues the download. Queueing one that is already queued or running changes nothing. */
async function queueDownload(
  assetId: string,
  orgId: string,
  actorId: string,
  sourceUrl: string,
  attemptId?: string
): Promise<void> {
  try {
    await enqueueVideoImport({ assetId, organizationId: orgId, actorId, sourceUrl, attemptId });
  } catch (error) {
    console.error('Failed to queue video import', { assetId, sourceHost: readVideoImportHost(sourceUrl), error });

    throw new AppError('The video import could not be queued. Try again shortly.', ErrorCodes.INTERNAL_ERROR, 503);
  }
}

function toImportResponse(asset: TAsset): TPublicApiImportVideoResponse {
  return {
    assetId: asset.id,
    title: asset.title ?? DEFAULT_TITLE,
    status: asset.status ?? 'processing',
    hlsStatus: asset.hlsStatus ?? 'none'
  };
}

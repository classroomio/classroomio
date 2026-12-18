import { randomUUID } from 'node:crypto';

import type { TAsset } from '@cio/db/types';
import type { TPublicApiImportVideo, TPublicApiImportVideoResponse } from '@cio/utils/validation/public-api';

import { db, type DbOrTxClient } from '@cio/db/drizzle';
import {
  countPendingVideoImports,
  createHlsAssetPlaceholder,
  lockOrgVideoImports,
  lockVideoImportAsset,
  patchVideoImportMarker,
  touchPendingVideoImportBySource
} from '@cio/db/queries/assets';
import {
  enqueueVideoImport,
  isRedisConfigured,
  isVideoImportJobLive,
  waitForRedisReady,
  withQueueDeadline
} from '@cio/jobs';
import {
  buildVideoImportMetadata,
  hashVideoImportSource,
  MAX_PENDING_VIDEO_IMPORTS,
  probeVideoImportSource,
  readVideoImportHost,
  resolveVideoImportSource
} from '@cio/core/services/assets/video-import';
import { assertStorageCapacityOrThrow } from '@cio/core/services/assets/storage-limit';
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
 * import sweep removes it once three hours pass with no call for it. The organization's lock covers only the
 * database work, and queueing holds a lock on that one import, so a slow queue never holds up its other imports.
 * The organization's storage limit is checked against the declared size, or one byte when the source declares none.
 * @throws AppError 403 when the import would take the account past its storage limit, 422 when the link is not allowed, unreachable or not a video, 413 when it is over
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

  if (!(await waitForRedisReady())) throw createNotQueuedError();

  const queueInput = { orgId, actorId, sourceUrl };
  const alreadyPending = await db.transaction(async (tx) => {
    await lockOrgVideoImports(orgId, tx);

    return touchPendingVideoImportBySource(orgId, sourceHash, tx);
  });

  if (alreadyPending) {
    await queueUnlessLive(queueInput, alreadyPending.id);

    return toImportResponse(alreadyPending);
  }

  await assertImportCapacity(orgId);

  const source = await probeVideoImportSource(sourceUrl);
  const incomingBytes = source.byteSize ?? 1;
  await assertStorageCapacityOrThrow(orgId, incomingBytes);

  const title = payload.title ?? source.fileName ?? DEFAULT_TITLE;
  const metadata = buildVideoImportMetadata(sourceUrl);

  const asset = await db.transaction(async (tx) => {
    await lockOrgVideoImports(orgId, tx);

    const pending = await touchPendingVideoImportBySource(orgId, sourceHash, tx);
    if (pending) return pending;

    await assertImportCapacity(orgId, tx);
    await assertStorageCapacityOrThrow(orgId, incomingBytes, tx);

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

  await queueUnlessLive(queueInput, asset.id);

  return toImportResponse(asset);
}

type TQueueInput = { orgId: string; actorId: string; sourceUrl: string };

/**
 * Queues the download of a reserved import under a new attempt id, unless its job is already live. Holds the import's
 * own lock, so of two requests for one import only the first queues it, and the attempt id of a running download
 * never changes. The previous attempt's failure cleanup no longer matches the new id.
 * @throws AppError 503 when the job can't be queued, which rolls the new attempt id back.
 */
async function queueUnlessLive(input: TQueueInput, assetId: string): Promise<void> {
  const { orgId, actorId, sourceUrl } = input;

  try {
    await db.transaction(async (tx) => {
      await lockVideoImportAsset(assetId, tx);

      if (await withQueueDeadline(isVideoImportJobLive(assetId), 'video import live check')) return;

      const attemptId = randomUUID();
      const claimed = await patchVideoImportMarker(assetId, orgId, { attemptId }, tx);
      if (!claimed) return;

      const enqueued = enqueueVideoImport({ assetId, organizationId: orgId, actorId, sourceUrl, attemptId });
      await withQueueDeadline(enqueued, 'video import enqueue');
    });
  } catch (error) {
    console.error('Failed to queue video import', { assetId, sourceHost: readVideoImportHost(sourceUrl), error });

    throw createNotQueuedError();
  }
}

function createNotQueuedError(): AppError {
  return new AppError('The video import could not be queued. Try again shortly.', ErrorCodes.INTERNAL_ERROR, 503);
}

function toImportResponse(asset: TAsset): TPublicApiImportVideoResponse {
  return {
    assetId: asset.id,
    title: asset.title ?? DEFAULT_TITLE,
    status: asset.status ?? 'processing',
    hlsStatus: asset.hlsStatus ?? 'none'
  };
}

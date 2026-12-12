import type {
  TPublicApiAssetThumbnails,
  TPublicApiRegenerateThumbnailsResponse
} from '@cio/utils/validation/public-api';

import { getAssetById } from '@cio/db/queries/assets';
import { selectAssetThumbnailService } from '@cio/core/services/assets/assets';
import { startThumbnailRegenJob } from '@cio/core/services/jobs/media-jobs';
import { getThumbnailSourceKey, resolveVideoThumbnailUrl } from '@cio/utils/functions';
import type { TAsset } from '@db/types';
import { assertAutomationActor } from '@api/services/v1/shared';
import { AppError, ErrorCodes } from '@api/utils/errors';

function toPublicThumbnails(asset: TAsset): TPublicApiAssetThumbnails {
  return {
    assetId: asset.id,
    thumbnailUrl: resolveVideoThumbnailUrl({ type: asset.provider, link: asset.sourceUrl }, asset.thumbnailUrl),
    candidates: asset.thumbnailCandidates ?? [],
    canRegenerate: getThumbnailSourceKey(asset) !== null
  };
}

export async function getPublicApiAssetThumbnailsService(
  orgId: string,
  assetId: string
): Promise<TPublicApiAssetThumbnails> {
  const asset = await getAssetById(assetId, orgId);
  if (!asset || asset.kind !== 'video') {
    throw new AppError('Video not found', ErrorCodes.NOT_FOUND, 404);
  }

  return toPublicThumbnails(asset);
}

export async function selectPublicApiAssetThumbnailService(
  orgId: string,
  assetId: string,
  url: string
): Promise<TPublicApiAssetThumbnails> {
  await getPublicApiAssetThumbnailsService(orgId, assetId);
  const updated = await selectAssetThumbnailService(orgId, assetId, url);

  return toPublicThumbnails(updated);
}

export async function regeneratePublicApiAssetThumbnailsService(
  orgId: string,
  actorId: string | null,
  assetId: string
): Promise<TPublicApiRegenerateThumbnailsResponse> {
  assertAutomationActor(actorId);

  const job = await startThumbnailRegenJob({
    organizationId: orgId,
    assetId,
    triggeredByProfileId: actorId
  });

  return { jobId: job.id, status: job.status };
}

import { env } from '@cio/core/config/env';
import { getActiveOrganizationPlan } from '@cio/db/queries/organization';
import { getAssetsByIds } from '@cio/db/queries/assets';
import { getSiteByOrgId, getSitePage } from '@cio/db/queries/site';
import { canUseSitePaidFeatures } from '@cio/utils/plans';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { collectAssetIds } from './sanitize';

export async function isSitePaidOrg(orgId: string): Promise<boolean> {
  const activePlan = await getActiveOrganizationPlan(orgId);

  return canUseSitePaidFeatures(activePlan?.planName, env.PUBLIC_IS_SELFHOSTED === 'true');
}

export function assertSitePaid(isPaid: boolean, message: string): void {
  if (isPaid) return;

  throw new AppError(message, ErrorCodes.UPGRADE_REQUIRED, 403);
}

export async function requireSite(orgId: string) {
  const site = await getSiteByOrgId(orgId);

  if (!site) throw new AppError('Site not found', ErrorCodes.SITE_NOT_FOUND, 404);

  return site;
}

export async function requireSitePage(siteId: string, pageId: string) {
  const page = await getSitePage(siteId, pageId);

  if (!page) throw new AppError('Page not found', ErrorCodes.SITE_PAGE_NOT_FOUND, 404);

  return page;
}

/**
 * Throws SITE_ASSET_NOT_FOUND unless every asset referenced by `value` belongs to the org.
 */
export async function assertAssetsBelongToOrg(orgId: string, value: unknown): Promise<void> {
  const assetIds = collectAssetIds(value);

  if (assetIds.length === 0) return;

  const ownedAssets = await getAssetsByIds(assetIds, orgId);

  if (ownedAssets.length === assetIds.length) return;

  throw new AppError(
    'An image or media file does not belong to this organization',
    ErrorCodes.SITE_ASSET_NOT_FOUND,
    422
  );
}

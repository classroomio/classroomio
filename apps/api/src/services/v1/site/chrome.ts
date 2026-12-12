import type { TPublicApiSetSiteChrome } from '@cio/utils/validation/public-api';
import { updateSiteChromeService } from '@api/services/site/site';
import { assertOrgAdmin } from '@api/services/v1/shared';

import { requirePublicApiSite } from './pages';

export async function getPublicApiSiteChromeService(orgId: string, actorId: string | null) {
  await assertOrgAdmin(orgId, actorId);

  const site = await requirePublicApiSite(orgId);

  return { chrome: site.draftChrome };
}

/**
 * Replaces the working chrome through the dashboard's `updateSiteChromeService`, which sanitises text and checks links
 * and asset ownership. Takes effect on the live site only when a person publishes.
 */
export async function setPublicApiSiteChromeService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiSetSiteChrome
) {
  await assertOrgAdmin(orgId, actorId);
  await requirePublicApiSite(orgId);

  const { draftChrome } = await updateSiteChromeService(orgId, payload);

  return { chrome: draftChrome };
}

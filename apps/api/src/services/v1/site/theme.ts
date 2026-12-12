import type { TPublicApiSetSiteTheme } from '@cio/utils/validation/public-api';
import { updateSiteThemeService } from '@api/services/site/site';
import { assertOrgAdmin } from '@api/services/v1/shared';

import { requirePublicApiSite } from './pages';

/**
 * Sets the working theme through the dashboard's `updateSiteThemeService`, so the paid-plan rule for presets and
 * overrides is the same. Takes effect on the live site only when a person publishes.
 */
export async function setPublicApiSiteThemeService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiSetSiteTheme
) {
  await assertOrgAdmin(orgId, actorId);
  await requirePublicApiSite(orgId);

  return updateSiteThemeService(orgId, payload);
}

import type { TPublicApiUpdateOriginalitySettings } from '@cio/utils/validation/public-api';
import { getOrgOriginalitySettings, updateOrgOriginalitySettings } from '@api/services/integrity';
import { assertAutomationActor, assertOrgAdmin } from '../shared';

/** Org admins only, like every other `/public-api/v1/organization` route. */
export async function getPublicApiOriginalitySettingsService(orgId: string, actorId: string | null) {
  await assertOrgAdmin(orgId, actorId);

  return getOrgOriginalitySettings(orgId);
}

/** Org admins only; throws UPGRADE_REQUIRED (403) unless the plan includes Originality. */
export async function updatePublicApiOriginalitySettingsService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiUpdateOriginalitySettings
) {
  await assertOrgAdmin(orgId, actorId);
  assertAutomationActor(actorId);

  return updateOrgOriginalitySettings(orgId, payload, actorId);
}

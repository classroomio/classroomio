import { ZKbSiteSettings } from '@cio/utils/validation/kb';
import type { TPublicApiUpdateKbSiteSettings } from '@cio/utils/validation/public-api';
import { getKbSiteSettingsService, mergeKbSiteSettingsService } from '@api/services/kb/site';
import { assertOrgAdmin, assertOrgMember } from '../shared';

export async function getPublicApiKbSiteSettingsService(orgId: string, actorId: string | null) {
  await assertOrgMember(orgId, actorId);

  return getKbSiteSettingsService(orgId);
}

/** Merges the sent fields over the saved help center settings, with the dashboard's plan rule for themes. */
export async function updatePublicApiKbSiteSettingsService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiUpdateKbSiteSettings
) {
  await assertOrgAdmin(orgId, actorId);

  const { home, ...fields } = payload;
  const definedFields = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
  const definedHome = Object.fromEntries(Object.entries(home ?? {}).filter(([, value]) => value !== undefined));

  return mergeKbSiteSettingsService(orgId, (current) => {
    const mergedHome = { ...current.home, ...definedHome };

    return ZKbSiteSettings.parse({ ...current, ...definedFields, home: mergedHome });
  });
}

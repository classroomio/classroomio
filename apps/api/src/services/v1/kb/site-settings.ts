import { ZKbSiteSettings } from '@cio/utils/validation/kb';
import type { TPublicApiUpdateKbSiteSettings } from '@cio/utils/validation/public-api';
import { getKbSiteSettingsService, mergeKbSiteSettingsService } from '@api/services/kb/site';
import { assertOrgAdmin, assertOrgMember } from '../shared';

export async function getPublicApiKbSiteSettingsService(orgId: string, actorId: string | null) {
  await assertOrgMember(orgId, actorId);

  return getKbSiteSettingsService(orgId);
}

function withoutUndefined(value: object) {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined));
}

/** Merges the sent fields over the saved help center settings, with the dashboard's plan rule for themes. */
export async function updatePublicApiKbSiteSettingsService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiUpdateKbSiteSettings
) {
  await assertOrgAdmin(orgId, actorId);

  const { home, address, features, ...fields } = payload;
  const definedFields = withoutUndefined(fields);
  const definedHome = withoutUndefined(home ?? {});
  const definedAddress = withoutUndefined(address ?? {});
  const definedFeatures = withoutUndefined(features ?? {});

  return mergeKbSiteSettingsService(orgId, (current) => {
    const mergedHome = { ...current.home, ...definedHome };
    const mergedAddress = { ...current.address, ...definedAddress };
    const mergedFeatures = { ...current.features, ...definedFeatures };

    return ZKbSiteSettings.parse({
      ...current,
      ...definedFields,
      home: mergedHome,
      address: mergedAddress,
      features: mergedFeatures
    });
  });
}

import { isDeepStrictEqual } from 'node:util';

import { getOrganizationById } from '@cio/db/queries/organization';
import { isOrganizationSitePublished, setOrganizationSiteBuilderEnabled } from '@cio/db/queries/site';
import type { TEnableSiteBuilder } from '@cio/utils/validation/site';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { getOrCreateSite } from './site';

/**
 * Turns Site Builder on for the org: creates its site from the legacy landing page when missing, then sets the org
 * flag. Public pages keep rendering the legacy landing page until the first publish.
 */
export async function enableSiteBuilderService(orgId: string, input: TEnableSiteBuilder) {
  await getOrCreateSite(orgId, input.copy);
  await setOrganizationSiteBuilderEnabled(orgId, true);

  return { enabled: true as const };
}

function landingPageLockedError() {
  return new AppError(
    'The landing page is managed by Site Builder and can no longer be edited here',
    ErrorCodes.SITE_LANDING_PAGE_LOCKED,
    409,
    'landingpage'
  );
}

/**
 * Rejects a change to `organization.landingpage` once the org has published its site, because the legacy page no
 * longer feeds anything public. Re-sending the stored value is allowed, as the dashboard saves whole organizations.
 * Throws SITE_LANDING_PAGE_LOCKED (409).
 */
export async function assertLegacyLandingPageWritable(orgId: string, incoming: unknown): Promise<void> {
  if (!(await isOrganizationSitePublished(orgId))) return;

  const organization = await getOrganizationById(orgId);

  if (isDeepStrictEqual(incoming, organization?.landingpage)) return;

  throw landingPageLockedError();
}

/**
 * Rejects any write to one field of `organization.landingpage` once the org has published its site.
 * Throws SITE_LANDING_PAGE_LOCKED (409).
 */
export async function assertLegacyLandingPageUnlocked(orgId: string): Promise<void> {
  if (await isOrganizationSitePublished(orgId)) throw landingPageLockedError();
}

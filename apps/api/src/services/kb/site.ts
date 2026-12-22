import { AppError, ErrorCodes } from '@api/utils/errors';
import { getActiveOrganizationPlan, getOrganizationById, updateOrganization } from '@cio/db/queries/organization';
import { getOrganizationIdBySiteName, getPublicKbSiteByOrgSiteName } from '@cio/db/queries/kb/public-kb-page';
import { searchPublicKbPages } from '@cio/db/queries/kb/kb-page-search';
import { isFreeLandingPageTheme } from '@cio/utils/constants';
import { hasPlanFeature, PLAN, PLAN_FEATURE } from '@cio/utils/plans';
import { normalizeKbSiteSettings, type TKbSiteSettings } from '@cio/utils/validation/kb';

export async function getKbSiteSettingsService(organizationId: string): Promise<TKbSiteSettings> {
  const organization = await getOrganizationById(organizationId);
  if (!organization) {
    throw new AppError('Organization not found', ErrorCodes.ORG_NOT_FOUND, 404);
  }

  return normalizeKbSiteSettings(organization.settings?.kb?.site);
}

/**
 * Saves how public kb pages look. A theme override follows the landing page plan rule, so a free
 * organization cannot reach a paid theme through the help center.
 */
export async function updateKbSiteSettingsService(organizationId: string, data: TKbSiteSettings) {
  if (data.theme && !isFreeLandingPageTheme(data.theme)) {
    const activePlan = await getActiveOrganizationPlan(organizationId);
    const planName = activePlan?.planName ?? PLAN.BASIC;

    if (!hasPlanFeature(planName, PLAN_FEATURE.PAID_LANDING_THEMES)) {
      throw new AppError('Help center themes require a paid plan', ErrorCodes.UPGRADE_REQUIRED, 403);
    }
  }

  const site = normalizeKbSiteSettings(data);
  const updated = await updateOrganization(organizationId, { settings: { kb: { site } } });
  if (!updated) {
    throw new AppError('Organization not found', ErrorCodes.ORG_NOT_FOUND, 404);
  }

  return normalizeKbSiteSettings(updated.settings?.kb?.site);
}

export async function getPublicKbSiteService(siteName: string) {
  const site = await getPublicKbSiteByOrgSiteName(siteName);
  if (!site) {
    return null;
  }

  const settings = normalizeKbSiteSettings(site.org.kbSite);
  const org = {
    id: site.org.id,
    name: site.org.name,
    siteName: site.org.siteName,
    avatarUrl: site.org.avatarUrl,
    landingTheme: site.org.landingTheme
  };

  return { org, settings, pages: site.pages };
}

/** Searches an academy's public pages. Unknown sites return no results rather than an error. */
export async function searchPublicKbSiteService(siteName: string, query: string) {
  const organizationId = await getOrganizationIdBySiteName(siteName);
  if (!organizationId) {
    return [];
  }

  return searchPublicKbPages(organizationId, query);
}

import { AppError, ErrorCodes } from '@api/utils/errors';
import { db } from '@cio/db/drizzle';
import {
  getActiveOrganizationPlan,
  getOrganizationById,
  getOrganizationByIdForUpdate,
  updateOrganization
} from '@cio/db/queries/organization';
import {
  getOrganizationIdBySiteName,
  getPublicKbSiteByOrgSiteName,
  organizationHasPublicKbPage
} from '@cio/db/queries/kb/public-kb-page';
import { cachedRead } from '@api/utils/redis/cached-read';
import { ORG_HELP_SITE_PUBLIC_TTL_SECONDS, orgHelpSitePublicKey } from '@api/utils/redis/key-generators';
import { searchPublicKbPages } from '@cio/db/queries/kb/kb-page-search';
import { listMostViewedKbPageIds } from '@cio/db/queries/kb/kb-page-feedback';
import { isFreeLandingPageTheme } from '@cio/utils/constants';
import { hasPlanFeature, PLAN, PLAN_FEATURE } from '@cio/utils/plans';
import { isKbAskAiEnabled } from '@api/utils/kb-ask-ai';
import { normalizeKbSiteSettings, type TKbSiteSettings } from '@cio/utils/validation/kb';
import type { KbReaderScope } from '@cio/db/queries/kb';
import { resolveKbSiteReaderScope } from './access';

/** The caller's organization roles from the session, keyed by organization id. Empty for anonymous readers. */
export type KbReaderOrgRoles = Record<string, number> | undefined;

/**
 * The help-site reader scope for a site: a signed-in member of the site's organization reads member pages,
 * everyone else reads public pages only. Returns null when the site does not exist.
 */
export async function resolveKbSiteReader(
  siteName: string,
  orgRoles: KbReaderOrgRoles
): Promise<{ organizationId: string; scope: KbReaderScope } | null> {
  const organizationId = await getOrganizationIdBySiteName(siteName);
  if (!organizationId) {
    return null;
  }

  return { organizationId, scope: resolveKbSiteReaderScope(orgRoles?.[organizationId]) };
}

export async function getKbSiteSettingsService(organizationId: string): Promise<TKbSiteSettings> {
  const organization = await getOrganizationById(organizationId);
  if (!organization) {
    throw new AppError('Organization not found', ErrorCodes.ORG_NOT_FOUND, 404);
  }

  return normalizeKbSiteSettings(organization.settings?.kb?.site);
}

async function assertKbSiteThemeAllowed(organizationId: string, data: TKbSiteSettings) {
  if (!data.theme || isFreeLandingPageTheme(data.theme)) return;

  const activePlan = await getActiveOrganizationPlan(organizationId);
  const planName = activePlan?.planName ?? PLAN.BASIC;
  if (!hasPlanFeature(planName, PLAN_FEATURE.PAID_LANDING_THEMES)) {
    throw new AppError('Help center themes require a paid plan', ErrorCodes.UPGRADE_REQUIRED, 403);
  }
}

/**
 * Saves how public kb pages look. A theme override follows the landing page plan rule, so a free
 * organization cannot reach a paid theme through the help center.
 */
export async function updateKbSiteSettingsService(organizationId: string, data: TKbSiteSettings) {
  await assertKbSiteThemeAllowed(organizationId, data);

  const site = normalizeKbSiteSettings(data);
  const updated = await updateOrganization(organizationId, { settings: { kb: { site } } });
  if (!updated) {
    throw new AppError('Organization not found', ErrorCodes.ORG_NOT_FOUND, 404);
  }

  return normalizeKbSiteSettings(updated.settings?.kb?.site);
}

/**
 * Applies `merge` to the saved help center settings while the organization row is locked, so two partial
 * updates sent at once both land instead of the later one restoring fields the earlier one changed.
 */
export async function mergeKbSiteSettingsService(
  organizationId: string,
  merge: (current: TKbSiteSettings) => TKbSiteSettings
) {
  return db.transaction(async (tx) => {
    const organization = await getOrganizationByIdForUpdate(organizationId, tx);
    if (!organization) {
      throw new AppError('Organization not found', ErrorCodes.ORG_NOT_FOUND, 404);
    }

    const current = normalizeKbSiteSettings(organization.settings?.kb?.site);
    const merged = merge(current);
    await assertKbSiteThemeAllowed(organizationId, merged);

    const site = normalizeKbSiteSettings(merged);
    const updated = await updateOrganization(organizationId, { settings: { kb: { site } } }, tx);

    return normalizeKbSiteSettings(updated.settings?.kb?.site);
  });
}

export async function getPublicKbSiteService(siteName: string, orgRoles: KbReaderOrgRoles) {
  const reader = await resolveKbSiteReader(siteName, orgRoles);
  if (!reader) {
    return null;
  }

  const site = await getPublicKbSiteByOrgSiteName(siteName, reader.scope);
  if (!site) {
    return null;
  }

  const savedSettings = normalizeKbSiteSettings(site.org.kbSite);
  const askAi = savedSettings.features.askAi && (reader.scope !== 'anonymous' || isKbAskAiEnabled());
  const settings = { ...savedSettings, features: { ...savedSettings.features, askAi } };
  const org = {
    id: site.org.id,
    name: site.org.name,
    siteName: site.org.siteName,
    avatarUrl: site.org.avatarUrl,
    landingTheme: site.org.landingTheme
  };

  const popularPageIds = await listPopularPublicKbPageIds(
    site.org.id,
    site.pages.map((page) => page.id)
  );

  return {
    org,
    settings,
    pages: site.pages,
    spaces: site.spaces,
    readerScope: site.readerScope,
    hiddenMemberPageCount: site.hiddenMemberPageCount,
    popularPageIds
  };
}

const KB_SITE_POPULAR_WINDOW_DAYS = 30;
const KB_SITE_POPULAR_LIMIT = 6;

/** The most viewed pages of the last 30 days that are on the help site, busiest first. */
async function listPopularPublicKbPageIds(organizationId: string, publicPageIds: string[]) {
  const since = new Date(Date.now() - KB_SITE_POPULAR_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  return listMostViewedKbPageIds(organizationId, publicPageIds, since, KB_SITE_POPULAR_LIMIT);
}

/** Searches the pages the reader may see on an academy's help site. Unknown sites return no results. */
export async function searchPublicKbSiteService(siteName: string, query: string, orgRoles: KbReaderOrgRoles) {
  const reader = await resolveKbSiteReader(siteName, orgRoles);
  if (!reader) {
    return [];
  }

  return searchPublicKbPages(reader.organizationId, query, reader.scope);
}

export type OrgHelpSiteSummary = { path: string; name: string | null; hasPublicPages: boolean };

/**
 * Where an organization's help site lives and whether anyone can read a page on it, for the academy site's
 * header and footer link. The public-page flag is cached for a few minutes, since every academy page asks.
 */
export async function getOrgHelpSiteSummary(organization: {
  id: string;
  settings?: { kb?: { site?: unknown } } | null;
}): Promise<OrgHelpSiteSummary> {
  const { address } = normalizeKbSiteSettings(organization.settings?.kb?.site);
  const key = orgHelpSitePublicKey(organization.id);
  const { data: hasPublicPages } = await cachedRead(key, ORG_HELP_SITE_PUBLIC_TTL_SECONDS, () =>
    organizationHasPublicKbPage(organization.id)
  );

  return { path: address.path, name: address.name, hasPublicPages };
}

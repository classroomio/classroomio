import { db } from '@cio/db/drizzle';
import { getOrganizationById } from '@cio/db/queries/organization';
import {
  countSitePagesByKind,
  createSiteIfMissing,
  createSitePage,
  getSiteByOrgId,
  listSitePages,
  updateSiteChrome,
  updateSiteTheme
} from '@cio/db/queries/site';
import { isFreeLandingPageTheme } from '@cio/utils/constants/org';
import {
  DEFAULT_LANDING_PAGE_CONVERSION_COPY,
  DEFAULT_SITE_SYSTEM_COPY,
  buildSiteSystemPages,
  convertLandingPageToSite
} from '@cio/utils/site-builder';
import { isUniqueConstraintViolation } from '@cio/utils/errors';
import { SITE_PAID_PAGE_LIMIT } from '@cio/utils/plans';
import { ZSiteChrome, type TSiteChrome, type TSiteConversionCopy, type TSiteTheme } from '@cio/utils/validation/site';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { assertAssetsBelongToOrg, assertSitePaid, isSitePaidOrg, requireSite } from './context';
import { assertSafeHrefs, sanitizeTextTree } from './sanitize';

/**
 * The org's site, created from its legacy landing page on first use. Only admin routes call this, never anonymous reads.
 * `copy` is the text the conversion writes as the author's own, in the admin's language; omitted fields are English.
 */
export async function getOrCreateSite(orgId: string, copy: TSiteConversionCopy = {}) {
  const existingSite = await getSiteByOrgId(orgId);

  if (existingSite && (await countSitePagesByKind(existingSite.id, 'HOME')) > 0) return existingSite;

  const organization = await getOrganizationById(orgId);

  if (!organization) throw new AppError('Organization not found', ErrorCodes.ORGANIZATION_NOT_FOUND, 404);

  const converted = convertLandingPageToSite(
    { name: organization.name, avatarUrl: organization.avatarUrl, landingpage: organization.landingpage },
    {
      catalogHeading: copy.catalogHeading ?? DEFAULT_LANDING_PAGE_CONVERSION_COPY.catalogHeading,
      browseCourses: copy.browseCourses ?? DEFAULT_LANDING_PAGE_CONVERSION_COPY.browseCourses
    }
  );
  const systemPages = buildSiteSystemPages({
    catalogTitle: copy.catalogTitle ?? DEFAULT_SITE_SYSTEM_COPY.catalogTitle,
    catalogPageTitle: copy.catalogPageTitle ?? DEFAULT_SITE_SYSTEM_COPY.catalogPageTitle,
    courseTemplatePageTitle: copy.courseTemplatePageTitle ?? DEFAULT_SITE_SYSTEM_COPY.courseTemplatePageTitle,
    notFoundPageTitle: copy.notFoundPageTitle ?? DEFAULT_SITE_SYSTEM_COPY.notFoundPageTitle,
    notFoundTitle: copy.notFoundTitle ?? DEFAULT_SITE_SYSTEM_COPY.notFoundTitle,
    notFoundText: copy.notFoundText ?? DEFAULT_SITE_SYSTEM_COPY.notFoundText,
    notFoundButton: copy.notFoundButton ?? DEFAULT_SITE_SYSTEM_COPY.notFoundButton
  });

  try {
    return await db.transaction(async (tx) => {
      const site = await createSiteIfMissing(
        { organizationId: orgId, theme: converted.theme, draftChrome: converted.chrome },
        tx
      );

      if ((await countSitePagesByKind(site.id, 'HOME', tx)) > 0) return site;

      await createSitePage(
        {
          siteId: site.id,
          kind: 'HOME',
          slug: '',
          title: organization.name,
          draftDocument: converted.homeDocument,
          position: 0
        },
        tx
      );

      for (const page of systemPages) {
        await createSitePage(
          {
            siteId: site.id,
            kind: page.kind,
            slug: page.slug,
            title: page.title,
            draftDocument: page.document,
            position: page.position
          },
          tx
        );
      }

      return site;
    });
  } catch (error) {
    if (isUniqueConstraintViolation(error)) return requireSite(orgId);

    throw error;
  }
}

export async function getSiteOverview(orgId: string) {
  const site = await getOrCreateSite(orgId);
  const pages = await listSitePages(site.id);
  const isPaid = await isSitePaidOrg(orgId);

  return {
    site: {
      id: site.id,
      theme: site.theme,
      draftChrome: site.draftChrome,
      publishedAt: site.publishedAt,
      createdAt: site.createdAt,
      updatedAt: site.updatedAt
    },
    pages,
    plan: { isPaid, maxPages: SITE_PAID_PAGE_LIMIT }
  };
}

/**
 * Sets the draft theme. Non-free presets, custom themes and token overrides need a paid plan.
 */
export async function updateSiteThemeService(orgId: string, theme: TSiteTheme) {
  const site = await requireSite(orgId);
  const needsPaidPlan = !isFreeLandingPageTheme(theme.preset) || Object.keys(theme.overrides).length > 0;

  if (needsPaidPlan) assertSitePaid(await isSitePaidOrg(orgId), 'This theme requires a paid plan');

  const updated = await updateSiteTheme(site.id, theme);

  if (!updated) throw new AppError('Site not found', ErrorCodes.SITE_NOT_FOUND, 404);

  return { theme: updated.theme };
}

export async function updateSiteChromeService(orgId: string, chrome: TSiteChrome) {
  const site = await requireSite(orgId);
  const parsed = ZSiteChrome.safeParse(sanitizeTextTree(chrome));

  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message ?? 'Invalid chrome', ErrorCodes.SITE_DOCUMENT_INVALID, 422);
  }

  assertSafeHrefs(parsed.data);
  await assertAssetsBelongToOrg(orgId, parsed.data);

  const updated = await updateSiteChrome(site.id, parsed.data);

  if (!updated) throw new AppError('Site not found', ErrorCodes.SITE_NOT_FOUND, 404);

  return { draftChrome: updated.draftChrome };
}

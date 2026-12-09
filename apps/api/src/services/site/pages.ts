import { db } from '@cio/db/drizzle';
import {
  copySiteBlockItems,
  createSitePage,
  deleteSitePage,
  deleteSiteRedirectByFromPath,
  getSitePageBySlug,
  listSiteBlockItems,
  listSitePages,
  repointSiteRedirects,
  updateSiteChrome,
  updateSitePageSettings,
  upsertSiteRedirect
} from '@cio/db/queries/site';
import type { TSite, TSitePage } from '@cio/db/types';
import { isReservedSiteSlug } from '@cio/utils/constants/site';
import { syncHeaderPageLink } from '@cio/utils/site-builder';
import { SITE_PAID_PAGE_LIMIT } from '@cio/utils/plans';
import {
  SITE_DOCUMENT_VERSION,
  type TCreateSitePage,
  type TSiteChrome,
  type TSitePageDocument,
  type TUpdateSitePageSettings
} from '@cio/utils/validation/site';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { assertSitePaid, isSitePaidOrg, requireSite, requireSitePage } from './context';
import { findSitePostAtPagePath } from './posts';

const EMPTY_DOCUMENT: TSitePageDocument = { version: SITE_DOCUMENT_VERSION, sections: [] };

const createNavItemId = () => crypto.randomUUID();

/**
 * Adds or removes the page's header link when its "show in navigation" flag is set, inside the caller's transaction.
 */
async function syncHeaderForPage(
  site: TSite,
  page: { slug: string; title: string },
  show: boolean,
  tx: Parameters<typeof updateSiteChrome>[2]
) {
  const chrome = site.draftChrome as TSiteChrome;
  const nextChrome = syncHeaderPageLink(chrome, page, show, createNavItemId);

  if (nextChrome !== chrome) await updateSiteChrome(site.id, nextChrome, tx);
}

async function assertSlugAvailable(site: TSite, slug: string, ownPageId?: string) {
  if (isReservedSiteSlug(slug)) {
    throw new AppError('This slug is reserved by the platform', ErrorCodes.SITE_SLUG_RESERVED, 422, 'slug');
  }

  const existingPage = await getSitePageBySlug(site.id, slug);

  if (existingPage && existingPage.id !== ownPageId) {
    throw new AppError('Another page already uses this slug', ErrorCodes.SITE_SLUG_TAKEN, 409, 'slug');
  }

  if (await findSitePostAtPagePath(site, slug)) {
    throw new AppError('A post already uses this URL', ErrorCodes.SITE_SLUG_TAKEN, 409, 'slug');
  }
}

async function toPageDetail(page: TSitePage) {
  const items = await listSiteBlockItems(page.id);
  const blockItems: Record<string, string[]> = {};

  for (const item of items) {
    const targetId = item.courseId ?? item.postId;

    if (!targetId) continue;

    blockItems[item.blockId] = [...(blockItems[item.blockId] ?? []), targetId];
  }

  return {
    id: page.id,
    siteId: page.siteId,
    kind: page.kind,
    slug: page.slug,
    title: page.title,
    seo: page.seo,
    showInNav: page.showInNav,
    access: page.access,
    status: page.status,
    draftVersion: page.draftVersion,
    position: page.position,
    draftDocument: page.draftDocument,
    blockItems,
    updatedByProfileId: page.updatedByProfileId,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt
  };
}

export async function getSitePageDetail(orgId: string, pageId: string) {
  const site = await requireSite(orgId);
  const page = await requireSitePage(site.id, pageId);

  return toPageDetail(page);
}

export async function createSitePageService(orgId: string, actorProfileId: string, input: TCreateSitePage) {
  const site = await requireSite(orgId);

  assertSitePaid(await isSitePaidOrg(orgId), 'Custom pages require a paid plan');

  const pages = await listSitePages(site.id);

  if (pages.length >= SITE_PAID_PAGE_LIMIT) {
    throw new AppError(
      `A site can have at most ${SITE_PAID_PAGE_LIMIT} pages`,
      ErrorCodes.SITE_PAGE_LIMIT_REACHED,
      403
    );
  }

  await assertSlugAvailable(site, input.slug);

  const sourcePage = input.source.kind === 'duplicate' ? await requireSitePage(site.id, input.source.pageId) : null;

  const created = await db.transaction(async (tx) => {
    await deleteSiteRedirectByFromPath(site.id, `/${input.slug}`, tx);

    const page = await createSitePage(
      {
        siteId: site.id,
        kind: 'CUSTOM',
        slug: input.slug,
        title: input.title,
        seo: input.seo,
        showInNav: input.showInNav,
        access: input.access,
        draftDocument: sourcePage?.draftDocument ?? EMPTY_DOCUMENT,
        updatedByProfileId: actorProfileId
      },
      tx
    );

    if (sourcePage) await copySiteBlockItems(sourcePage.id, page.id, tx);

    if (input.showInNav) await syncHeaderForPage(site, page, true, tx);

    return page;
  });

  return toPageDetail(created);
}

/**
 * Updates title, SEO, navigation, access and slug. Renaming a custom page repoints redirects that targeted the old path
 * and, with `createRedirect`, adds a redirect from the old path. System pages keep their slug.
 */
export async function updateSitePageSettingsService(
  orgId: string,
  pageId: string,
  actorProfileId: string,
  patch: TUpdateSitePageSettings
) {
  const site = await requireSite(orgId);
  const page = await requireSitePage(site.id, pageId);
  const { createRedirect, slug, ...settings } = patch;
  const isSlugChange = slug !== undefined && slug !== page.slug;

  if (isSlugChange && page.kind !== 'CUSTOM') {
    throw new AppError('System pages cannot be renamed', ErrorCodes.SITE_SYSTEM_PAGE_LOCKED, 403, 'slug');
  }

  if (settings.access === 'learners') {
    if (page.kind === 'HOME') {
      throw new AppError('The home page must be public', ErrorCodes.VALIDATION_ERROR, 422, 'access');
    }

    assertSitePaid(await isSitePaidOrg(orgId), 'Learners-only pages require a paid plan');
  }

  if (isSlugChange) await assertSlugAvailable(site, slug, page.id);

  const updated = await db.transaction(async (tx) => {
    const updatedPage = await updateSitePageSettings(
      site.id,
      pageId,
      { ...settings, ...(isSlugChange ? { slug } : {}) },
      actorProfileId,
      tx
    );

    if (updatedPage && settings.showInNav !== undefined && settings.showInNav !== page.showInNav) {
      await syncHeaderForPage(site, updatedPage, settings.showInNav, tx);
    }

    if (!isSlugChange) return updatedPage;

    const oldPath = `/${page.slug}`;
    const newPath = `/${slug}`;

    await deleteSiteRedirectByFromPath(site.id, newPath, tx);
    await repointSiteRedirects(site.id, oldPath, newPath, tx);

    if (createRedirect) await upsertSiteRedirect(site.id, { fromPath: oldPath, toPath: newPath, permanent: true }, tx);

    return updatedPage;
  });

  if (!updated) throw new AppError('Page not found', ErrorCodes.SITE_PAGE_NOT_FOUND, 404);

  return toPageDetail(updated);
}

export async function deleteSitePageService(orgId: string, pageId: string) {
  const site = await requireSite(orgId);
  const page = await requireSitePage(site.id, pageId);

  if (page.kind !== 'CUSTOM') {
    throw new AppError('System pages cannot be deleted', ErrorCodes.SITE_SYSTEM_PAGE_LOCKED, 403);
  }

  await deleteSitePage(site.id, pageId);

  return { id: pageId };
}

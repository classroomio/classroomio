import {
  getSiteRevision,
  getSiteRevisionPageDocument,
  listSitePages,
  listSiteRevisions,
  publishSite,
  updateSiteChrome,
  updateSiteTheme
} from '@cio/db/queries/site';
import { isFreeLandingPageTheme } from '@cio/utils/constants/org';
import { ZSiteChrome, ZSitePageDocument, type TRestoreSiteRevision } from '@cio/utils/validation/site';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { runSitePublishChecks } from './checks';
import { isSitePaidOrg, requireSite, requireSitePage } from './context';
import { saveSitePageDraft } from './draft';

/**
 * Publishes the listed pages (all when `pageIds` is omitted). Errors from the pre-publish checks on the pages being
 * published, or on the site as a whole, block the publish with SITE_PUBLISH_BLOCKED (422); `GET /site/checks` has the detail.
 */
export async function publishSiteService(
  orgId: string,
  actorProfileId: string,
  input: { pageIds?: string[]; label?: string }
) {
  const site = await requireSite(orgId);
  const pages = await listSitePages(site.id);
  const knownPageIds = new Set(pages.map((page) => page.id));

  if (input.pageIds?.some((pageId) => !knownPageIds.has(pageId))) {
    throw new AppError('Page not found', ErrorCodes.SITE_PAGE_NOT_FOUND, 404, 'pageIds');
  }

  const checks = await runSitePublishChecks(orgId);
  const publishingPageIds = new Set(input.pageIds ?? knownPageIds);
  const blockingErrors = checks.errors.filter((check) => check.pageId === null || publishingPageIds.has(check.pageId));

  if (blockingErrors.length > 0) {
    throw new AppError(`Fix ${blockingErrors.length} issue(s) before publishing`, ErrorCodes.SITE_PUBLISH_BLOCKED, 422);
  }

  const result = await publishSite({
    siteId: site.id,
    pageIds: input.pageIds,
    label: input.label,
    publishedByProfileId: actorProfileId
  });

  if (!result) throw new AppError('Site not found', ErrorCodes.SITE_NOT_FOUND, 404);

  return {
    publishedAt: result.site.publishedAt,
    revisionId: result.revision.id,
    publishedPageIds: result.publishedPageIds,
    warnings: checks.warnings
  };
}

export async function listSiteRevisionsService(orgId: string, query: { page: number; limit: number }) {
  const site = await requireSite(orgId);
  const revisions = await listSiteRevisions(site.id, {
    limit: query.limit + 1,
    offset: (query.page - 1) * query.limit
  });
  const hasMore = revisions.length > query.limit;

  return { items: revisions.slice(0, query.limit), page: query.page, limit: query.limit, hasMore };
}

/**
 * Copies a revision into the drafts, never into the published site. Pages are restored one by one through the draft save
 * path, so each is validated, sanitised and plan-checked. Pages deleted since the revision are skipped. Without
 * `pageIds` the chrome and, when the plan allows it, the theme are restored too.
 */
export async function restoreSiteRevisionService(
  orgId: string,
  actorProfileId: string,
  revisionId: string,
  input: TRestoreSiteRevision
) {
  const site = await requireSite(orgId);
  const revision = await getSiteRevision(site.id, revisionId);

  if (!revision) throw new AppError('Revision not found', ErrorCodes.SITE_REVISION_NOT_FOUND, 404);

  const currentPages = await listSitePages(site.id);
  const currentPageIds = new Set(currentPages.map((page) => page.id));
  const requestedPageIds = input.pageIds ? new Set(input.pageIds) : null;
  const restoredPageIds: string[] = [];
  const skippedPageIds: string[] = [];

  for (const entry of revision.snapshot.pages) {
    if (requestedPageIds && !requestedPageIds.has(entry.id)) continue;

    const document = currentPageIds.has(entry.id)
      ? await getSiteRevisionPageDocument(site.id, revisionId, entry.id)
      : null;

    if (!document) {
      skippedPageIds.push(entry.id);

      continue;
    }

    const parsed = ZSitePageDocument.safeParse(document);

    if (!parsed.success) {
      throw new AppError('A stored page no longer matches the current format', ErrorCodes.SITE_DOCUMENT_INVALID, 422);
    }

    const page = await requireSitePage(site.id, entry.id);

    await saveSitePageDraft(orgId, entry.id, actorProfileId, {
      document: parsed.data,
      expectedVersion: page.draftVersion
    });
    restoredPageIds.push(entry.id);
  }

  if (requestedPageIds) return { restoredPageIds, skippedPageIds, chromeRestored: false, themeRestored: false };

  const chrome = ZSiteChrome.safeParse(revision.snapshot.chrome);

  if (chrome.success) await updateSiteChrome(site.id, chrome.data);

  const theme = revision.snapshot.theme;
  const needsPaidPlan = !isFreeLandingPageTheme(theme.preset) || Object.keys(theme.overrides).length > 0;
  const canRestoreTheme = !needsPaidPlan || (await isSitePaidOrg(orgId));

  if (canRestoreTheme) await updateSiteTheme(site.id, theme);

  return { restoredPageIds, skippedPageIds, chromeRestored: chrome.success, themeRestored: canRestoreTheme };
}

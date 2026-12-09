import {
  getSiteRevision,
  getSiteRevisionPageContent,
  listOrgCourseIdsAmong,
  listSitePages,
  listSitePostIdsAmong,
  listSiteRevisions,
  publishSite,
  replaceSiteBlockItems,
  replaceSiteBlockPostItems,
  updateSiteChrome,
  updateSiteTheme
} from '@cio/db/queries/site';
import { isFreeLandingPageTheme } from '@cio/utils/constants/org';
import {
  ZSiteChrome,
  ZSitePageDocument,
  type TRestoreSiteRevision,
  type TSitePageDocument,
  type TSitePicks
} from '@cio/utils/validation/site';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { runSitePublishChecks } from './checks';
import { isSitePaidOrg, requireSite, requireSitePage } from './context';
import { listDocumentBlocks, saveSitePageDraft } from './draft';

/**
 * Publishes the listed pages (all when `pageIds` is omitted). Errors from the pre-publish checks on the pages being
 * published, or on the site as a whole, block the publish with SITE_PUBLISH_BLOCKED (422); `GET /site/checks` has the detail.
 * A save that lands between the checks and the publish fails it with SITE_DRAFT_CONFLICT (409), so nothing unchecked goes live.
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

  const checkedPageUpdatedAt = Object.fromEntries(pages.map((page) => [page.id, page.updatedAt]));
  const checks = await runSitePublishChecks(orgId);
  const publishingPageIds = new Set(input.pageIds ?? knownPageIds);
  const blockingErrors = checks.errors.filter((check) => check.pageId === null || publishingPageIds.has(check.pageId));

  if (blockingErrors.length > 0) {
    throw new AppError(`Fix ${blockingErrors.length} issue(s) before publishing`, ErrorCodes.SITE_PUBLISH_BLOCKED, 422);
  }

  const outcome = await publishSite({
    siteId: site.id,
    pageIds: input.pageIds,
    label: input.label,
    publishedByProfileId: actorProfileId,
    checked: { siteUpdatedAt: site.updatedAt, pageUpdatedAt: checkedPageUpdatedAt }
  });

  if (!outcome) throw new AppError('Site not found', ErrorCodes.SITE_NOT_FOUND, 404);

  if (outcome.status === 'conflict') {
    throw new AppError(
      'The site changed while it was being checked. Publish again.',
      ErrorCodes.SITE_DRAFT_CONFLICT,
      409
    );
  }

  const { result } = outcome;

  return {
    publishedAt: result.site.publishedAt,
    revisionId: result.revision.id,
    publishedPageIds: result.publishedPageIds,
    warnings: checks.warnings
  };
}

/**
 * Brings a revision's hand-picked items back into the page's draft: every picked course grid gets the revision's ordered
 * course ids minus courses that no longer belong to the org, and every Posts block gets its post ids minus posts that
 * no longer belong to the site.
 */
async function restoreSitePicks(
  orgId: string,
  siteId: string,
  pageId: string,
  document: TSitePageDocument,
  picks: TSitePicks
) {
  const blocks = listDocumentBlocks(document);
  const courseBlocks = blocks.filter((block) => block.type === 'course-grid');
  const postBlocks = blocks.filter((block) => block.type === 'posts');
  const pickedCourseIds = [...new Set(courseBlocks.flatMap((block) => picks[block.id] ?? []))];
  const pickedPostIds = [...new Set(postBlocks.flatMap((block) => picks[block.id] ?? []))];
  const ownedCourseIds = new Set(await listOrgCourseIdsAmong(orgId, pickedCourseIds));
  const ownedPostIds = new Set(await listSitePostIdsAmong(siteId, pickedPostIds));

  for (const block of courseBlocks) {
    const courseIds = (picks[block.id] ?? []).filter((courseId) => ownedCourseIds.has(courseId));

    await replaceSiteBlockItems(pageId, block.id, courseIds);
  }

  for (const block of postBlocks) {
    const postIds = (picks[block.id] ?? []).filter((postId) => ownedPostIds.has(postId));

    await replaceSiteBlockPostItems(pageId, block.id, postIds);
  }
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
 * path, so each is validated, sanitised and plan-checked, and their hand-picked courses and posts come back with them.
 * Pages deleted since the revision are skipped. Without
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

    const content = currentPageIds.has(entry.id)
      ? await getSiteRevisionPageContent(site.id, revisionId, entry.id)
      : null;

    if (!content) {
      skippedPageIds.push(entry.id);

      continue;
    }

    const parsed = ZSitePageDocument.safeParse(content.document);

    if (!parsed.success) {
      throw new AppError('A stored page no longer matches the current format', ErrorCodes.SITE_DOCUMENT_INVALID, 422);
    }

    const page = await requireSitePage(site.id, entry.id);

    await saveSitePageDraft(orgId, entry.id, actorProfileId, {
      document: parsed.data,
      expectedVersion: page.draftVersion
    });
    await restoreSitePicks(orgId, site.id, entry.id, parsed.data, content.picks);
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

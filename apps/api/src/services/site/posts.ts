import { db } from '@cio/db/drizzle';
import {
  countSitePostsByStatus,
  createSitePost,
  deleteSiteRedirectByFromPath,
  deleteSitePost,
  getSitePageBySlug,
  getSitePost,
  getSitePostBySlug,
  listOrgAuthorProfileIdsAmong,
  listOrgTagIdsAmong,
  listSitePages,
  listSitePostSlugs,
  listSitePostSlugsLike,
  listSitePosts,
  repointSiteRedirects,
  replaceSitePostTags,
  setSitePostStatus,
  updateSiteChrome,
  updateSitePost,
  upsertSiteRedirect,
  type TSitePostDetail,
  type TSitePostSummary
} from '@cio/db/queries/site';
import type { TSite } from '@cio/db/types';
import { isUniqueConstraintViolation } from '@cio/utils/errors';
import { resolveSlugCollision, slugifyTitle } from '@cio/utils/validation';
import {
  buildSitePostPath,
  countSitePostWords,
  getSitePostPlainText,
  getSitePostsHomePath,
  matchSitePostPath,
  readMinutesFromWordCount,
  type TCreateSitePost,
  type TListSitePostsQuery,
  type TPublishSitePostInput,
  type TSiteChrome,
  type TUpdateSitePost,
  type TUpdateSitePostsSettings
} from '@cio/utils/validation/site';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { assertAssetsBelongToOrg, assertSitePaid, isSitePaidOrg, requireSite } from './context';
import { sanitizePostBodyHtml, assertSafeHrefs } from './sanitize';

function toPostSummary(post: TSitePostSummary, homePath: string) {
  return {
    id: post.id,
    slug: post.slug,
    path: buildSitePostPath(homePath, post.slug),
    title: post.title,
    excerpt: post.excerpt,
    cover: post.coverImage,
    status: post.status,
    publishAt: post.publishAt,
    authorProfileId: post.authorProfileId,
    authorName: post.authorName,
    tags: post.tags,
    readMinutes: readMinutesFromWordCount(post.wordCount),
    createdAt: post.createdAt,
    updatedAt: post.updatedAt
  };
}

function toPostDetail(post: TSitePostDetail, homePath: string) {
  return {
    id: post.id,
    slug: post.slug,
    path: buildSitePostPath(homePath, post.slug),
    title: post.title,
    excerpt: post.excerpt,
    cover: post.coverImage,
    body: post.body,
    seo: post.seo,
    status: post.status,
    publishAt: post.publishAt,
    authorProfileId: post.authorProfileId,
    authorName: post.authorName,
    tags: post.tags,
    readMinutes: readMinutesFromWordCount(countSitePostWords(post.body)),
    createdAt: post.createdAt,
    updatedAt: post.updatedAt
  };
}

function homePathOf(site: TSite): string {
  return getSitePostsHomePath(site.draftChrome as TSiteChrome);
}

async function requirePost(siteId: string, postId: string) {
  const post = await getSitePost(siteId, postId);

  if (!post) throw new AppError('Post not found', ErrorCodes.SITE_POST_NOT_FOUND, 404);

  return post;
}

async function assertPostSlugFree(site: TSite, slug: string, ownPostId?: string) {
  const existingPost = await getSitePostBySlug(site.id, slug);

  if (existingPost && existingPost.id !== ownPostId) {
    throw new AppError('Another post already uses this URL', ErrorCodes.SITE_SLUG_TAKEN, 409, 'slug');
  }

  const pagePath = buildSitePostPath(homePathOf(site), slug).slice(1);

  if (await getSitePageBySlug(site.id, pagePath)) {
    throw new AppError('A page already uses this URL', ErrorCodes.SITE_SLUG_TAKEN, 409, 'slug');
  }
}

async function assertPostReferencesBelongToOrg(orgId: string, input: TUpdateSitePost) {
  assertSafeHrefs(input.seo);
  await assertAssetsBelongToOrg(orgId, { cover: input.cover, seo: input.seo });

  const uniqueTagIds = [...new Set(input.tagIds)];
  const ownedTagIds = new Set(await listOrgTagIdsAmong(orgId, uniqueTagIds));

  if (uniqueTagIds.some((tagId) => !ownedTagIds.has(tagId))) {
    throw new AppError('One or more tags were not found', ErrorCodes.SITE_TAG_NOT_FOUND, 422, 'tagIds');
  }

  if (!input.authorProfileId) return;

  const authors = await listOrgAuthorProfileIdsAmong(orgId, [input.authorProfileId]);

  if (authors.length === 0) {
    throw new AppError(
      'The author is not a member of this organization',
      ErrorCodes.SITE_AUTHOR_NOT_FOUND,
      422,
      'authorProfileId'
    );
  }
}

function toWriteValues(input: TUpdateSitePost) {
  return {
    slug: input.slug,
    title: input.title,
    excerpt: input.excerpt || null,
    coverImage: input.cover,
    body: sanitizePostBodyHtml(input.body),
    seo: input.seo,
    authorProfileId: input.authorProfileId
  };
}

/**
 * Posts of the org's site for the Posts tab, with the filter's total and the count of every status for the tab badges.
 */
export async function listSitePostsService(orgId: string, query: TListSitePostsQuery) {
  const site = await requireSite(orgId);
  const homePath = homePathOf(site);
  const [{ items, total }, counts] = await Promise.all([
    listSitePosts(site.id, {
      status: query.status,
      search: query.q,
      tagSlug: query.tag,
      limit: query.limit,
      offset: (query.page - 1) * query.limit
    }),
    countSitePostsByStatus(site.id)
  ]);

  return {
    items: items.map((post) => toPostSummary(post, homePath)),
    total,
    page: query.page,
    limit: query.limit,
    counts: { ...counts, all: counts.draft + counts.published + counts.scheduled },
    homePath
  };
}

export async function getSitePostService(orgId: string, postId: string) {
  const site = await requireSite(orgId);

  return toPostDetail(await requirePost(site.id, postId), homePathOf(site));
}

/**
 * Creates a draft. A missing slug is derived from the title and made unique; an explicit slug that is taken throws
 * SITE_SLUG_TAKEN (409). The author defaults to the caller. Posts need a paid plan.
 */
export async function createSitePostService(orgId: string, actorProfileId: string, input: TCreateSitePost) {
  const site = await requireSite(orgId);

  assertSitePaid(await isSitePaidOrg(orgId), 'Posts require a paid plan');

  const slug =
    input.slug ??
    resolveSlugCollision(slugifyTitle(input.title), await listSitePostSlugsLike(site.id, slugifyTitle(input.title)));
  const content: TUpdateSitePost = { ...input, slug, authorProfileId: input.authorProfileId ?? actorProfileId };

  await assertPostSlugFree(site, slug);
  await assertPostReferencesBelongToOrg(orgId, content);

  try {
    const created = await db.transaction(async (tx) => {
      const post = await createSitePost(
        { siteId: site.id, ...toWriteValues(content), status: 'draft', publishAt: null },
        tx
      );

      await replaceSitePostTags(post.id, [...new Set(content.tagIds)], tx);

      return post;
    });

    return toPostDetail(await requirePost(site.id, created.id), homePathOf(site));
  } catch (error) {
    if (isUniqueConstraintViolation(error)) {
      throw new AppError('Another post already uses this URL', ErrorCodes.SITE_SLUG_TAKEN, 409, 'slug');
    }

    throw error;
  }
}

/**
 * Replaces a post's content. Changing the slug of a live post repoints redirects that targeted the old URL and adds a
 * redirect from it, which visitors get after the next site publish.
 */
export async function updateSitePostService(orgId: string, postId: string, input: TUpdateSitePost) {
  const site = await requireSite(orgId);
  const existing = await requirePost(site.id, postId);
  const isSlugChange = input.slug !== existing.slug;

  if (isSlugChange) await assertPostSlugFree(site, input.slug, postId);

  await assertPostReferencesBelongToOrg(orgId, input);

  try {
    await db.transaction(async (tx) => {
      await updateSitePost(site.id, postId, toWriteValues(input), tx);
      await replaceSitePostTags(postId, [...new Set(input.tagIds)], tx);

      if (!isSlugChange || existing.status === 'draft') return;

      const homePath = homePathOf(site);
      const oldPath = buildSitePostPath(homePath, existing.slug);
      const newPath = buildSitePostPath(homePath, input.slug);

      await deleteSiteRedirectByFromPath(site.id, newPath, tx);
      await repointSiteRedirects(site.id, oldPath, newPath, tx);
      await upsertSiteRedirect(site.id, { fromPath: oldPath, toPath: newPath, permanent: true }, tx);
    });
  } catch (error) {
    if (isUniqueConstraintViolation(error)) {
      throw new AppError('Another post already uses this URL', ErrorCodes.SITE_SLUG_TAKEN, 409, 'slug');
    }

    throw error;
  }

  return toPostDetail(await requirePost(site.id, postId), homePathOf(site));
}

/**
 * Publishes now, or schedules when `publishAt` is in the future. Publishing an already live post without a time keeps
 * its original date. A post needs a title and some body text to go live. Posts need a paid plan.
 */
export async function publishSitePostService(orgId: string, postId: string, input: TPublishSitePostInput) {
  const site = await requireSite(orgId);

  assertSitePaid(await isSitePaidOrg(orgId), 'Posts require a paid plan');

  const post = await requirePost(site.id, postId);

  if (getSitePostPlainText(post.body).length === 0) {
    throw new AppError('Write something before publishing', ErrorCodes.SITE_POST_NOT_PUBLISHABLE, 422, 'body');
  }

  const now = new Date();
  const isLive = post.status === 'published' && post.publishAt !== null;
  const publishAt = input.publishAt ?? (isLive ? (post.publishAt as string) : now.toISOString());
  const status = new Date(publishAt).getTime() > now.getTime() ? 'scheduled' : 'published';

  await setSitePostStatus(site.id, postId, { status, publishAt });

  return toPostDetail(await requirePost(site.id, postId), homePathOf(site));
}

export async function unpublishSitePostService(orgId: string, postId: string) {
  const site = await requireSite(orgId);

  await requirePost(site.id, postId);
  await setSitePostStatus(site.id, postId, { status: 'draft', publishAt: null });

  return toPostDetail(await requirePost(site.id, postId), homePathOf(site));
}

export async function deleteSitePostService(orgId: string, postId: string) {
  const site = await requireSite(orgId);
  const isDeleted = await deleteSitePost(site.id, postId);

  if (!isDeleted) throw new AppError('Post not found', ErrorCodes.SITE_POST_NOT_FOUND, 404);

  return { id: postId };
}

/**
 * Sets the path of the page that hosts the Posts listing. Existing post URLs move with it once the site is published,
 * so the call is refused while a page already owns one of the resulting URLs.
 */
export async function updateSitePostsSettingsService(orgId: string, input: TUpdateSitePostsSettings) {
  const site = await requireSite(orgId);
  const [postSlugs, pages] = await Promise.all([listSitePostSlugs(site.id), listSitePages(site.id)]);
  const pageSlugs = new Set(pages.map((page) => page.slug));
  const clash = postSlugs.find((slug) => pageSlugs.has(buildSitePostPath(input.homePath, slug).slice(1)));

  if (clash) throw new AppError('A page already uses the URL of a post', ErrorCodes.SITE_SLUG_TAKEN, 409, 'homePath');

  const chrome = site.draftChrome as TSiteChrome;

  await updateSiteChrome(site.id, { ...chrome, posts: { homePath: input.homePath } });

  return { homePath: input.homePath };
}

/**
 * Whether a page at `slug` would take the URL of an existing post.
 */
export async function findSitePostAtPagePath(site: TSite, slug: string) {
  const postSlug = matchSitePostPath(homePathOf(site), slug);

  return postSlug ? getSitePostBySlug(site.id, postSlug) : null;
}

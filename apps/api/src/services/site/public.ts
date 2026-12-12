import { getOrganizationById, getOrganizationBySiteName } from '@cio/db/queries/organization';
import {
  getPublishedSitePostBySlug,
  getPublishedSiteSnapshotByOrgId,
  getSitePost,
  listPublishedSitePostSitemapRows,
  listRelatedPublishedSitePosts
} from '@cio/db/queries/site';
import type { TSitePageKind } from '@cio/utils/constants/site';
import {
  SITE_POST_RELATED_LIMIT,
  buildSitePostPath,
  getSitePostsHomePath,
  readMinutesFromWordCount,
  countSitePostWords,
  toPublicSitePageDocument,
  type TPublicSitePagePayload,
  type TPublicSitePageQuery,
  type TPublicSitePostPayload,
  type TPublicSitePostQuery,
  type TPublicSiteSitemapQuery,
  type TSitePublicPost
} from '@cio/utils/validation/site';
import { cachedRead } from '@api/utils/redis/cached-read';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { resolveSiteBlockData, toSitePostCard } from './data-blocks';
import { sanitizePostBodyHtml } from './sanitize';
import { requireSite, requireSitePage } from './context';
import { verifySitePreviewToken } from './preview';

const PAGE_DATA_CACHE_TTL_SECONDS = 60;
export type { TPublicSitePagePayload };

const SITEMAP_KINDS: readonly TSitePageKind[] = ['HOME', 'CUSTOM', 'CATALOG'];

type TViewer = { orgRoles: Record<string, number> };

export async function resolvePublicOrganization(query: { siteName?: string; organizationId?: string }) {
  const organization = query.siteName
    ? await getOrganizationBySiteName(query.siteName)
    : await getOrganizationById(query.organizationId as string);

  if (!organization || organization.isRestricted) {
    throw new AppError('Organization not found', ErrorCodes.ORGANIZATION_NOT_FOUND, 404);
  }

  return organization;
}

function normalizePagePath(path: string): string {
  return path.replace(/^\/+|\/+$/g, '').toLowerCase();
}

/**
 * The published page at `path` for an org, its chrome, theme and resolved data blocks; or the redirect for that path;
 * or the site's not-found page. A learners-only page is returned only when the viewer belongs to the org and its data
 * is never cached. Throws SITE_NOT_PUBLISHED (404) while the org has no published snapshot.
 */
export async function getPublishedSitePageService(
  query: TPublicSitePageQuery,
  viewer: TViewer
): Promise<TPublicSitePagePayload> {
  const organization = await resolvePublicOrganization(query);
  const published = await getPublishedSiteSnapshotByOrgId(organization.id);

  if (!published) throw new AppError('This organization has not published a site', ErrorCodes.SITE_NOT_PUBLISHED, 404);

  const { snapshot } = published;
  const path = normalizePagePath(query.path);
  const base = {
    siteId: published.siteId,
    organizationId: organization.id,
    publishedAt: published.publishedAt,
    theme: snapshot.theme,
    chrome: snapshot.chrome,
    nav: snapshot.pages
      .filter((page) => page.showInNav && page.access === 'public' && page.kind !== 'NOT_FOUND')
      .map((page) => ({ title: page.title, slug: page.slug })),
    postsPath: getSitePostsHomePath(snapshot.chrome)
  };

  const redirect = snapshot.redirects.find((candidate) => candidate.fromPath === `/${path}`);

  if (redirect) {
    return {
      ...base,
      redirect: { toPath: redirect.toPath, permanent: redirect.permanent },
      isNotFound: false,
      page: null,
      data: {}
    };
  }

  const matchedPage = snapshot.pages.find((page) => page.kind !== 'NOT_FOUND' && page.slug === path);
  const page = matchedPage ?? snapshot.pages.find((candidate) => candidate.kind === 'NOT_FOUND');

  if (!page) return { ...base, redirect: null, isNotFound: true, page: null, data: {} };

  if (page.access === 'learners' && viewer.orgRoles[organization.id] === undefined) {
    throw new AppError('This page is for learners only', ErrorCodes.SITE_LEARNERS_ONLY, 403);
  }

  const resolve = () => resolveSiteBlockData(organization.id, page.id, page.document, page.picks ?? {});
  const data =
    page.access === 'learners'
      ? await resolve()
      : (
          await cachedRead(
            `site:page-data:${published.siteId}:${published.publishedAt}:${page.id}`,
            PAGE_DATA_CACHE_TTL_SECONDS,
            resolve
          )
        ).data;

  return {
    ...base,
    redirect: null,
    isNotFound: !matchedPage,
    page: {
      id: page.id,
      kind: page.kind,
      slug: page.slug,
      title: page.title,
      seo: page.seo,
      access: page.access,
      document: toPublicSitePageDocument(page.document)
    },
    data
  };
}

/**
 * Paths of published pages that search engines may index: public, not marked noindex, not system error or template pages.
 */
export async function getPublishedSiteSitemapService(query: TPublicSiteSitemapQuery) {
  const organization = await resolvePublicOrganization(query);
  const published = await getPublishedSiteSnapshotByOrgId(organization.id);

  if (!published) throw new AppError('This organization has not published a site', ErrorCodes.SITE_NOT_PUBLISHED, 404);

  const pageEntries = published.snapshot.pages
    .filter((page) => SITEMAP_KINDS.includes(page.kind) && page.access === 'public' && !page.seo.noindex)
    .map((page) => ({ path: `/${page.slug}`, lastModified: published.publishedAt }));
  const homePath = getSitePostsHomePath(published.snapshot.chrome);
  const posts = await listPublishedSitePostSitemapRows(published.siteId);
  const postEntries = posts.map((post) => ({
    path: buildSitePostPath(homePath, post.slug),
    lastModified: post.updatedAt
  }));

  return { entries: [...pageEntries, ...postEntries] };
}

/**
 * The draft of one page with its site theme and chrome, for a signed preview link. The token is checked against the page id.
 */
export async function getSitePreviewService(pageId: string, token: string): Promise<TPublicSitePagePayload> {
  const { orgId } = verifySitePreviewToken(token, pageId);
  const site = await requireSite(orgId);
  const page = await requireSitePage(site.id, pageId);
  const data = await resolveSiteBlockData(orgId, page.id, page.draftDocument);

  return {
    siteId: site.id,
    organizationId: orgId,
    publishedAt: site.publishedAt,
    theme: site.theme,
    chrome: site.draftChrome,
    nav: [],
    postsPath: getSitePostsHomePath(site.draftChrome),
    redirect: null,
    isNotFound: false,
    page: {
      id: page.id,
      kind: page.kind,
      slug: page.slug,
      title: page.title,
      seo: page.seo,
      access: page.access,
      document: toPublicSitePageDocument(page.draftDocument)
    },
    data
  };
}

async function buildPostPayload(
  siteId: string,
  organizationId: string,
  chrome: TPublicSitePostPayload['chrome'],
  base: Pick<TPublicSitePostPayload, 'publishedAt' | 'theme' | 'nav'>,
  post: NonNullable<Awaited<ReturnType<typeof getPublishedSitePostBySlug>>>
): Promise<TPublicSitePostPayload> {
  const related = await listRelatedPublishedSitePosts(
    siteId,
    post.id,
    post.tags.map((tag) => tag.id),
    SITE_POST_RELATED_LIMIT
  );
  const card = toSitePostCard(post);
  const publicPost: TSitePublicPost = {
    ...card,
    readMinutes: readMinutesFromWordCount(countSitePostWords(post.body)),
    body: sanitizePostBodyHtml(post.body),
    seo: post.seo,
    updatedAt: post.updatedAt
  };

  return {
    siteId,
    organizationId,
    ...base,
    chrome,
    postsPath: getSitePostsHomePath(chrome),
    post: publicPost,
    related: related.map(toSitePostCard)
  };
}

/**
 * One published post with the published theme and chrome it renders in, and its related posts. Scheduled posts appear
 * once their time has passed. Throws SITE_NOT_PUBLISHED (404) while the org has no published snapshot and
 * SITE_POST_NOT_FOUND (404) for a draft, a future post or an unknown slug.
 */
export async function getPublishedSitePostService(query: TPublicSitePostQuery): Promise<TPublicSitePostPayload> {
  const organization = await resolvePublicOrganization(query);
  const published = await getPublishedSiteSnapshotByOrgId(organization.id);

  if (!published) throw new AppError('This organization has not published a site', ErrorCodes.SITE_NOT_PUBLISHED, 404);

  const { snapshot } = published;

  return (
    await cachedRead(
      `site:post:${published.siteId}:${published.publishedAt}:${query.slug}`,
      PAGE_DATA_CACHE_TTL_SECONDS,
      async () => {
        const post = await getPublishedSitePostBySlug(published.siteId, query.slug);

        if (!post) throw new AppError('Post not found', ErrorCodes.SITE_POST_NOT_FOUND, 404);

        return buildPostPayload(
          published.siteId,
          organization.id,
          snapshot.chrome,
          {
            publishedAt: published.publishedAt,
            theme: snapshot.theme,
            nav: snapshot.pages
              .filter((page) => page.showInNav && page.access === 'public' && page.kind !== 'NOT_FOUND')
              .map((page) => ({ title: page.title, slug: page.slug }))
          },
          post
        );
      }
    )
  ).data;
}

/**
 * A post in any status with the draft theme and chrome, for a signed preview link. The token is checked against the post id.
 */
export async function getSitePostPreviewService(postId: string, token: string): Promise<TPublicSitePostPayload> {
  const { orgId } = verifySitePreviewToken(token, postId);
  const site = await requireSite(orgId);
  const post = await getSitePost(site.id, postId);

  if (!post) throw new AppError('Post not found', ErrorCodes.SITE_POST_NOT_FOUND, 404);

  const { authorName, tags, coverImage, body, publishAt, ...rest } = post;
  const related = await listRelatedPublishedSitePosts(
    site.id,
    post.id,
    tags.map((tag) => tag.id),
    SITE_POST_RELATED_LIMIT
  );

  return {
    siteId: site.id,
    organizationId: orgId,
    publishedAt: site.publishedAt,
    theme: site.theme,
    chrome: site.draftChrome,
    nav: [],
    postsPath: getSitePostsHomePath(site.draftChrome),
    post: {
      id: rest.id,
      slug: rest.slug,
      title: rest.title,
      excerpt: rest.excerpt,
      cover: coverImage ? { url: coverImage.url, alt: coverImage.alt } : null,
      publishedAt: publishAt,
      authorName,
      readMinutes: readMinutesFromWordCount(countSitePostWords(body)),
      tags: tags.map(({ name, slug }) => ({ name, slug })),
      body: sanitizePostBodyHtml(body),
      seo: rest.seo,
      updatedAt: rest.updatedAt
    },
    related: related.map(toSitePostCard)
  };
}

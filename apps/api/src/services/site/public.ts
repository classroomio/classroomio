import { getOrganizationById, getOrganizationBySiteName } from '@cio/db/queries/organization';
import { getPublishedSiteSnapshotByOrgId } from '@cio/db/queries/site';
import type { TSitePageAccess, TSitePageKind } from '@cio/utils/constants/site';
import {
  toPublicSitePageDocument,
  type TPublicSitePageQuery,
  type TPublicSiteSitemapQuery,
  type TSiteChrome,
  type TSitePageDocument,
  type TSitePageSeo,
  type TSiteTheme
} from '@cio/utils/validation/site';
import { cachedRead } from '@api/utils/redis/cached-read';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { resolveSiteBlockData, type TSiteBlockData } from './data-blocks';
import { requireSite, requireSitePage } from './context';
import { verifySitePreviewToken } from './preview';

const PAGE_DATA_CACHE_TTL_SECONDS = 60;
const SITEMAP_KINDS: readonly TSitePageKind[] = ['HOME', 'CUSTOM', 'CATALOG'];

export type TPublicSitePagePayload = {
  siteId: string;
  organizationId: string;
  publishedAt: string | null;
  theme: TSiteTheme;
  chrome: TSiteChrome;
  nav: Array<{ title: string; slug: string }>;
  redirect: { toPath: string; permanent: boolean } | null;
  isNotFound: boolean;
  page: {
    id: string;
    kind: TSitePageKind;
    slug: string;
    title: string;
    seo: TSitePageSeo;
    access: TSitePageAccess;
    document: TSitePageDocument;
  } | null;
  data: Record<string, TSiteBlockData>;
};

type TViewer = { orgRoles: Record<string, number> };

async function resolvePublicOrganization(query: { siteName?: string; organizationId?: string }) {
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
      .map((page) => ({ title: page.title, slug: page.slug }))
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

  const resolve = () => resolveSiteBlockData(organization.id, page.id, page.document);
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

  const entries = published.snapshot.pages
    .filter((page) => SITEMAP_KINDS.includes(page.kind) && page.access === 'public' && !page.seo.noindex)
    .map((page) => ({ path: `/${page.slug}`, lastModified: published.publishedAt }));

  return { entries };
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

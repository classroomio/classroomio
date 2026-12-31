import { error, redirect, type Cookies } from '@sveltejs/kit';
import type { MetaTagsProps } from 'svelte-meta-tags';
import { classroomio, getApiHeaders } from '$lib/utils/services/api';
import { getApiKeyHeaders, safeServerApi } from '$lib/utils/services/api/server';
import type { PublicOrg } from '$features/app/types';
import { resolveKbSiteChrome } from './kb-site-chrome';
import { kbPageCoverUrl, pickDefaultKbPageCover } from './kb-page-covers';
import { buildKbSiteIndex, getKbSiteBasePath, getKbSiteSpacePath, listKbSiteSpaceSections } from './kb-site-utils';
import {
  buildKbArticleJsonLd,
  buildKbHomeJsonLd,
  buildKbSpaceJsonLd,
  describeKbPage,
  resolveKbSiteRobots,
  type KbSiteSeoOrg,
  type KbSiteSpaceVisibility
} from './kb-site-seo';
import type { GetPublicKbPageSuccess, GetPublicKbSiteSuccess, PublicKbSite } from './types';

const OG_COVER_WIDTH = 1200;

type KbSiteParent = () => Promise<{ org: PublicOrg | null; orgSiteName: string }>;

/** Server key plus the reader's session cookie, so signed-in members of the academy see member pages. */
function readerHeaders(cookies: Cookies) {
  const session = getApiHeaders(cookies).headers;
  const server = getApiKeyHeaders().headers;

  return { headers: { ...server, cookie: session.cookie } };
}

export async function loadPublicKbSite(siteName: string, cookies: Cookies) {
  const result = await safeServerApi<GetPublicKbSiteSuccess>(() =>
    classroomio['org-site'].kb.$get({ query: { siteName } }, readerHeaders(cookies))
  );

  return result.ok ? result.body.data : null;
}

/** The help site as an anonymous visitor sees it, whoever asks, so crawler-facing files never list member pages. */
export async function loadCrawlerKbSite(siteName: string) {
  const result = await safeServerApi<GetPublicKbSiteSuccess>(() =>
    classroomio['org-site'].kb.$get({ query: { siteName } }, getApiKeyHeaders())
  );

  return result.ok ? result.body.data : null;
}

export async function loadPublicKbPage(siteName: string, kbPageSlug: string, cookies: Cookies) {
  const result = await safeServerApi<GetPublicKbPageSuccess>(() =>
    classroomio['org-site'].kb[':kbPageSlug'].$get(
      { param: { kbPageSlug }, query: { siteName } },
      readerHeaders(cookies)
    )
  );

  return result.ok ? result.body.data : null;
}

async function resolveSiteName(parent: KbSiteParent) {
  const { org, orgSiteName } = await parent();
  const siteName = orgSiteName || org?.siteName;
  if (!siteName) {
    throw error(404, 'Page not found');
  }

  return { org, siteName };
}

/**
 * Loads the help site home when the requested path segment is the address the academy chose.
 * Any other segment is a 404, so the route never serves a second copy of the site.
 */
export async function loadKbSiteHome(params: { parent: KbSiteParent; url: URL; cookies: Cookies; sitePath: string }) {
  const { org, siteName } = await resolveSiteName(params.parent);
  const site = await loadPublicKbSite(siteName, params.cookies);
  if (!site || site.settings.address.path !== params.sitePath) {
    throw error(404, 'Page not found');
  }

  const basePath = getKbSiteBasePath(site.settings);
  const pageUrl = new URL(basePath, params.url.origin).href;
  const title = kbSiteTitle(site);
  const robots = resolveKbSiteRobots({
    searchIndexing: site.settings.features.searchIndexing,
    spaceVisibility: 'anyone',
    searchParams: params.url.searchParams
  });
  const pageMetaTags = Object.freeze({
    title,
    canonical: pageUrl,
    robots,
    openGraph: { type: 'website', url: pageUrl, title },
    twitter: { title }
  }) satisfies MetaTagsProps;
  const structuredData = buildKbHomeJsonLd({ url: pageUrl, name: title, org: kbSiteSeoOrg(site, params.url) });

  return { org, site, basePath, pageMetaTags, structuredData, ...resolveKbSiteChrome(org?.landingpage, site.settings) };
}

export async function loadKbSiteArticle(params: {
  parent: KbSiteParent;
  url: URL;
  cookies: Cookies;
  sitePath: string;
  slug: string;
}) {
  const { org, siteName } = await resolveSiteName(params.parent);
  const [site, kbPage] = await Promise.all([
    loadPublicKbSite(siteName, params.cookies),
    loadPublicKbPage(siteName, params.slug, params.cookies)
  ]);
  if (!site || !kbPage || site.settings.address.path !== params.sitePath) {
    throw error(404, 'Page not found');
  }

  const basePath = getKbSiteBasePath(site.settings);
  const homeUrl = new URL(basePath, params.url.origin).href;
  const pageUrl = new URL(`${basePath}/${kbPage.slug}`, params.url.origin).href;
  const siteTitle = kbSiteTitle(site);
  const title = `${kbPage.title} | ${siteTitle}`;
  const contents = kbPage.blocks.map((block) => block.content);
  const description = describeKbPage(contents, kbPage.plainText);
  const robots = resolveKbSiteRobots({
    searchIndexing: site.settings.features.searchIndexing,
    spaceVisibility: kbPageSpaceVisibility(site, kbPage.spaceId),
    searchParams: params.url.searchParams
  });
  const ogImage = kbPage.coverImageUrl ? new URL(kbPage.coverImageUrl, params.url.origin).href : null;
  const shownCoverUrl = ogImage ?? kbPageCoverUrl(pickDefaultKbPageCover(kbPage.id).id, OG_COVER_WIDTH);
  const openGraphImages = ogImage ? [{ url: ogImage, alt: kbPage.title }] : [];
  const twitterImage = ogImage ? { image: ogImage, imageAlt: kbPage.title } : {};
  const pageMetaTags = Object.freeze({
    title,
    description,
    canonical: pageUrl,
    robots,
    openGraph: { type: 'article', url: pageUrl, title: kbPage.title, description, images: openGraphImages },
    twitter: { cardType: 'summary_large_image' as const, title: kbPage.title, description, ...twitterImage }
  }) satisfies MetaTagsProps;
  const space = kbSiteGroupedSpace(site, kbPage.spaceId);
  const spacePath = space ? getKbSiteSpacePath(basePath, space.slug) : null;
  const spaceUrl = spacePath ? new URL(spacePath, params.url.origin).href : null;
  const spaceCrumbs = space && spaceUrl ? [{ title: space.name, url: spaceUrl }] : [];
  const breadcrumbs = [
    { title: siteTitle, url: homeUrl },
    ...spaceCrumbs,
    ...kbPage.breadcrumbs.map((crumb) => ({ title: crumb.title, url: `${homeUrl}/${crumb.slug}` }))
  ];
  const structuredData = buildKbArticleJsonLd({
    url: pageUrl,
    title: kbPage.title,
    description,
    imageUrl: shownCoverUrl,
    updatedAt: kbPage.updatedAt,
    org: kbSiteSeoOrg(site, params.url),
    breadcrumbs,
    contents
  });

  return {
    org,
    site,
    kbPage,
    basePath,
    pageMetaTags,
    structuredData,
    ...resolveKbSiteChrome(org?.landingpage, site.settings)
  };
}

/**
 * Loads a space's page on the help site. A space the reader cannot read is a 404, the same as a page in it, so
 * anonymous visitors cannot tell a members-only space exists.
 */
export async function loadKbSiteSpace(params: {
  parent: KbSiteParent;
  url: URL;
  cookies: Cookies;
  sitePath: string;
  spaceSlug: string;
}) {
  const { org, siteName } = await resolveSiteName(params.parent);
  const site = await loadPublicKbSite(siteName, params.cookies);
  const space = site?.spaces.find((candidate) => candidate.slug === params.spaceSlug);
  if (!site || !space || site.settings.address.path !== params.sitePath) {
    throw error(404, 'Page not found');
  }

  const basePath = getKbSiteBasePath(site.settings);
  const homeUrl = new URL(basePath, params.url.origin).href;
  const pageUrl = new URL(getKbSiteSpacePath(basePath, space.slug), params.url.origin).href;
  const siteTitle = kbSiteTitle(site);
  const title = `${space.name} | ${siteTitle}`;
  const robots = resolveKbSiteRobots({
    searchIndexing: site.settings.features.searchIndexing,
    spaceVisibility: space.visibility,
    searchParams: params.url.searchParams
  });
  const pageMetaTags = Object.freeze({
    title,
    canonical: pageUrl,
    robots,
    openGraph: { type: 'website', url: pageUrl, title },
    twitter: { title }
  }) satisfies MetaTagsProps;
  const breadcrumbs = [
    { title: siteTitle, url: homeUrl },
    { title: space.name, url: pageUrl }
  ];
  const structuredData = buildKbSpaceJsonLd({
    url: pageUrl,
    name: space.name,
    org: kbSiteSeoOrg(site, params.url),
    breadcrumbs
  });

  return {
    org,
    site,
    space,
    basePath,
    pageMetaTags,
    structuredData,
    ...resolveKbSiteChrome(org?.landingpage, site.settings)
  };
}

/** The page's space when the help site groups pages by space, which it does once the reader can see more than one. */
function kbSiteGroupedSpace(site: PublicKbSite, spaceId: string | null) {
  const sections = listKbSiteSpaceSections(buildKbSiteIndex(site.pages), site.spaces);
  if (sections.length < 2) {
    return null;
  }

  return site.spaces.find((space) => space.id === spaceId) ?? null;
}

function kbSiteTitle(site: PublicKbSite) {
  return `${site.org.name} ${site.settings.address.name ?? 'Help Center'}`;
}

function kbSiteSeoOrg(site: PublicKbSite, url: URL): KbSiteSeoOrg {
  const logoUrl = site.org.avatarUrl ? new URL(site.org.avatarUrl, url.origin).href : null;

  return { name: site.org.name, url: new URL('/', url.origin).href, logoUrl };
}

/** Who may read the page's space; null when the page is in no space the reader can see. */
function kbPageSpaceVisibility(site: PublicKbSite, spaceId: string | null): KbSiteSpaceVisibility | null {
  const space = site.spaces.find((candidate) => candidate.id === spaceId);

  return space?.visibility ?? null;
}

/** `/kb` stays as an alias: it sends readers to the address the academy chose, keeping the page and query. */
export async function redirectToKbSiteAddress(params: {
  parent: KbSiteParent;
  url: URL;
  cookies: Cookies;
  slug?: string;
}) {
  const { siteName } = await resolveSiteName(params.parent);
  const site = await loadPublicKbSite(siteName, params.cookies);
  if (!site) {
    throw error(404, 'Page not found');
  }

  const basePath = getKbSiteBasePath(site.settings);
  const target = params.slug ? `${basePath}/${params.slug}` : basePath;

  throw redirect(308, `${target}${params.url.search}`);
}

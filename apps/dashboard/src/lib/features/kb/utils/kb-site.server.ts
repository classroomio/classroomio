import { error, redirect, type Cookies } from '@sveltejs/kit';
import type { MetaTagsProps } from 'svelte-meta-tags';
import { classroomio, getApiHeaders } from '$lib/utils/services/api';
import { getApiKeyHeaders, safeServerApi } from '$lib/utils/services/api/server';
import type { PublicOrg } from '$features/app/types';
import { resolveKbSiteChrome } from './kb-site-chrome';
import { getKbSiteBasePath } from './kb-site-utils';
import type { GetPublicKbPageSuccess, GetPublicKbSiteSuccess } from './types';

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
  const title = `${site.org.name} ${site.settings.address.name ?? 'Help Center'}`;
  const pageMetaTags = Object.freeze({
    title,
    canonical: pageUrl,
    openGraph: { type: 'website', url: pageUrl, title }
  }) satisfies MetaTagsProps;

  return { org, site, basePath, pageMetaTags, ...resolveKbSiteChrome(org?.landingpage, site.settings) };
}

export async function loadKbSiteArticle(params: { parent: KbSiteParent; url: URL; cookies: Cookies; sitePath: string; slug: string }) {
  const { org, siteName } = await resolveSiteName(params.parent);
  const [site, kbPage] = await Promise.all([loadPublicKbSite(siteName, params.cookies), loadPublicKbPage(siteName, params.slug, params.cookies)]);
  if (!site || !kbPage || site.settings.address.path !== params.sitePath) {
    throw error(404, 'Page not found');
  }

  const basePath = getKbSiteBasePath(site.settings);
  const pageUrl = new URL(`${basePath}/${kbPage.slug}`, params.url.origin).href;
  const description = kbPage.plainText.slice(0, 160);
  const pageMetaTags = Object.freeze({
    title: kbPage.title,
    description,
    canonical: pageUrl,
    openGraph: { type: 'article', url: pageUrl, title: kbPage.title, description }
  }) satisfies MetaTagsProps;

  return { org, site, kbPage, basePath, pageMetaTags, ...resolveKbSiteChrome(org?.landingpage, site.settings) };
}

/** `/kb` stays as an alias: it sends readers to the address the academy chose, keeping the page and query. */
export async function redirectToKbSiteAddress(params: { parent: KbSiteParent; url: URL; cookies: Cookies; slug?: string }) {
  const { siteName } = await resolveSiteName(params.parent);
  const site = await loadPublicKbSite(siteName, params.cookies);
  if (!site) {
    throw error(404, 'Page not found');
  }

  const basePath = getKbSiteBasePath(site.settings);
  const target = params.slug ? `${basePath}/${params.slug}` : basePath;

  throw redirect(308, `${target}${params.url.search}`);
}

import { fetchPublishedSitemap } from '$lib/server/api';
import { fallbackResponse, PUBLIC_CACHE_CONTROL } from '$lib/server/headers';
import { getRequestOrigin, resolveSiteOrganization } from '$lib/server/org-host';
import { buildSitemapXml } from '$lib/site/sitemap';

import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request, url, cookies }) => {
  const org = await resolveSiteOrganization(request, url, cookies);

  if (!org) return fallbackResponse();

  const sitemap = await fetchPublishedSitemap(org.id);

  if (!sitemap.ok) return fallbackResponse();

  return new Response(buildSitemapXml(getRequestOrigin(request, url), sitemap.data.entries), {
    headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': PUBLIC_CACHE_CONTROL }
  });
};

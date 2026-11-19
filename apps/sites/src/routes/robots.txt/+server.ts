import { fetchPublishedSitemap } from '$lib/server/api';
import { fallbackResponse, PUBLIC_CACHE_CONTROL } from '$lib/server/headers';
import { getRequestOrigin, resolveSiteOrganization } from '$lib/server/org-host';
import { buildRobotsTxt } from '$lib/site/sitemap';

import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request, url, cookies }) => {
  const org = await resolveSiteOrganization(request, url, cookies);

  if (!org) return fallbackResponse();

  const sitemap = await fetchPublishedSitemap(org.id);

  if (!sitemap.ok) return fallbackResponse();

  return new Response(buildRobotsTxt(getRequestOrigin(request, url)), {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': PUBLIC_CACHE_CONTROL }
  });
};

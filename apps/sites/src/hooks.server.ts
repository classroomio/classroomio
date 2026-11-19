import type { Handle, HandleServerError } from '@sveltejs/kit';
import { SITES_EMBED_PREFIX, SITES_PREVIEW_PREFIX } from '@cio/utils/functions';

import { getSitesConfig } from '$lib/server/config';
import { extendCsp, frameAncestorsPolicy } from '$lib/server/csp';
import {
  PRIVATE_CACHE_CONTROL,
  PUBLIC_CACHE_CONTROL,
  fallbackResponse,
  redirectResponse,
  withStatusAndHeaders
} from '$lib/server/headers';
import { resolveSiteRequest } from '$lib/server/site-request';

const SITE_PAGE_ROUTE_IDS = new Set(['/[...path]', '/course/[slug]']);

export const handleError: HandleServerError = ({ error, event, status, message }) => {
  const err = error as Error;

  console.error('[sites handleError]', {
    status,
    message,
    method: event.request.method,
    path: event.url.pathname,
    name: err?.name,
    msg: err?.message,
    stack: err?.stack
  });
};

export const handle: Handle = async ({ event, resolve }) => {
  const { pathname } = event.url;
  const isPreview = pathname.startsWith(SITES_PREVIEW_PREFIX);
  const isEmbed = pathname.startsWith(SITES_EMBED_PREFIX);
  let cacheControl = PRIVATE_CACHE_CONTROL;
  let status: number | null = null;

  if (event.route.id && SITE_PAGE_ROUTE_IDS.has(event.route.id)) {
    const site = await resolveSiteRequest(event.request, event.url, event.cookies);

    if (site.kind === 'fallback') return fallbackResponse();

    if (site.kind === 'redirect') return redirectResponse(site.status, site.location, site.cacheable);

    event.locals.site = site;
    cacheControl = site.cacheable && event.request.method === 'GET' ? PUBLIC_CACHE_CONTROL : PRIVATE_CACHE_CONTROL;
    status = site.status === 404 ? 404 : null;
  }

  let response = await resolve(event);
  const isHtml = response.headers.get('content-type')?.includes('text/html') ?? false;
  const headers: Record<string, string> = {};

  if (isHtml) {
    headers['cache-control'] = cacheControl;
    headers['referrer-policy'] = isPreview ? 'no-referrer' : 'strict-origin-when-cross-origin';
    headers['x-content-type-options'] = 'nosniff';

    if (isPreview || status === 404 || cacheControl === PRIVATE_CACHE_CONTROL) headers['x-robots-tag'] = 'noindex';
  }

  response = withStatusAndHeaders(response, status ?? response.status, headers);

  const contentSecurityPolicy = response.headers.get('content-security-policy');

  if (contentSecurityPolicy && !isEmbed) {
    response.headers.set('content-security-policy', extendCsp(contentSecurityPolicy, process.env));
  }

  response.headers.append('content-security-policy', frameAncestorsPolicy(isPreview, getSitesConfig().previewOrigins));

  return response;
};

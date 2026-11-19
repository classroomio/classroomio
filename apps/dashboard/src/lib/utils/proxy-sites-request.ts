import {
  SITES_FALLBACK_HEADER,
  hasPlatformSessionCookie,
  isCustomOrgSiteHost,
  isLocalOrPrivateHost,
  isSitesOnlyPath,
  isSitesPath
} from '@cio/utils/functions';

import { buildProxiedApiResponse, resolveBrowserForwardedHost } from './proxy-api-request';

/**
 * Hosts where the dashboard is the public entry point and so must route org-site paths itself: customer domains
 * (Approximated forwards them straight to the dashboard), self-hosted installs and local development. Hosts fronted by
 * the tenant-router Worker are routed there instead.
 */
function isDashboardFrontedHost(url: URL): boolean {
  if (process.env.PUBLIC_IS_SELFHOSTED === 'true') return true;
  if (url.host.includes('localhost') || isLocalOrPrivateHost(url.hostname)) return true;

  return isCustomOrgSiteHost(url, {
    appHost: process.env.PRIVATE_APP_HOST,
    firstPartyHosts: process.env.FIRST_PARTY_ORG_SITE_HOSTS
  });
}

/**
 * Mirrors `apps/tenant-router` org-site routing where the dashboard is the public entry point. Off until
 * `SITES_ORIGIN` (the `apps/sites` base URL) is set.
 */
export function shouldForwardToSites(request: Request, url: URL): boolean {
  if (!process.env.SITES_ORIGIN) return false;
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  if (!isDashboardFrontedHost(url)) return false;

  return isSitesPath(url.pathname, hasPlatformSessionCookie(request.headers.get('cookie')));
}

/**
 * Forward the request to apps/sites. Resolves to `null` when the org has no published site (a 404 carrying the
 * fallback header) or the sites service is unreachable, so the caller lets the dashboard answer instead.
 */
export async function proxyRequestToSites(request: Request): Promise<Response | null> {
  const sitesOrigin = process.env.SITES_ORIGIN;
  if (!sitesOrigin) return null;

  const url = new URL(request.url);
  const upstreamUrl = new URL(`${url.pathname}${url.search}`, sitesOrigin);

  const upstreamHeaders = new Headers(request.headers);
  upstreamHeaders.set('host', upstreamUrl.host);
  upstreamHeaders.set('x-forwarded-host', resolveBrowserForwardedHost(request, url));
  upstreamHeaders.set('x-forwarded-proto', url.protocol.replace(':', ''));
  upstreamHeaders.set('accept-encoding', 'identity');

  const forwardedFor = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    upstreamHeaders.set('x-forwarded-for', forwardedFor);
  }

  let upstreamResponse: Response;

  try {
    upstreamResponse = await fetch(upstreamUrl, {
      method: request.method,
      headers: upstreamHeaders,
      redirect: 'manual'
    });
  } catch (error) {
    console.error('proxyRequestToSites: sites upstream unreachable', error);

    return null;
  }

  const isFallback =
    upstreamResponse.status === 404 &&
    upstreamResponse.headers.has(SITES_FALLBACK_HEADER) &&
    !isSitesOnlyPath(url.pathname);

  if (isFallback) {
    await upstreamResponse.body?.cancel();

    return null;
  }

  const response = buildProxiedApiResponse(upstreamResponse);

  // Approximated replays Link preload headers as cached 103 Early Hints, which breaks later redirects on the same URL.
  response.headers.delete('link');

  return response;
}

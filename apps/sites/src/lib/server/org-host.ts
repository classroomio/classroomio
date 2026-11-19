import type { Cookies } from '@sveltejs/kit';
import { blockedSubdomain } from '@cio/utils/constants';
import { getOrgSiteSubdomain, isCustomOrgSiteHost, isLocalOrPrivateHost } from '@cio/utils/functions';

import {
  findFirstOrganization,
  findOrganizationByCustomDomain,
  findOrganizationBySiteName,
  type SiteOrganization
} from './api';
import { getSitesConfig } from './config';

const ORG_CACHE_TTL_MS = 30_000;
const ORG_CACHE_MAX_ENTRIES = 500;
const LOCAL_ORG_COOKIE = '_orgSiteName';

const orgCache = new Map<string, { expiresAt: number; org: SiteOrganization | null }>();

/**
 * The host the browser called: the tenant router and the dashboard bridge forward it as `x-forwarded-host`.
 */
export function getRequestHost(request: Request, url: URL): string {
  const forwarded = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();

  return forwarded || request.headers.get('host') || url.host;
}

export function getRequestOrigin(request: Request, url: URL): string {
  const protocol = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || url.protocol.replace(':', '');

  return `${protocol}://${getRequestHost(request, url)}`;
}

async function cachedLookup(key: string, lookup: () => Promise<SiteOrganization | null>) {
  const cached = orgCache.get(key);

  if (cached && cached.expiresAt > Date.now()) return cached.org;

  const org = await lookup();

  if (orgCache.size >= ORG_CACHE_MAX_ENTRIES) orgCache.clear();

  orgCache.set(key, { expiresAt: Date.now() + ORG_CACHE_TTL_MS, org });

  return org;
}

/**
 * The organization whose site the request is for, resolved the way the dashboard resolves it: the first organization
 * on a self-hosted install, a verified custom domain, a tenant subdomain, or on localhost the `?org=<siteName>`
 * query remembered in a cookie. Null when the host is not an organization site.
 */
export async function resolveSiteOrganization(
  request: Request,
  url: URL,
  cookies: Cookies
): Promise<SiteOrganization | null> {
  const config = getSitesConfig();

  if (config.isSelfHosted) return cachedLookup('first', findFirstOrganization);

  const hostUrl = new URL(`${url.protocol}//${getRequestHost(request, url)}`);
  const isLocalHost = hostUrl.host.includes('localhost') || isLocalOrPrivateHost(hostUrl.hostname);

  if (isLocalHost) {
    const requestedSiteName = url.searchParams.get('org');

    if (requestedSiteName)
      cookies.set(LOCAL_ORG_COOKIE, requestedSiteName, { path: '/', httpOnly: false, secure: false });

    const siteName = requestedSiteName ?? cookies.get(LOCAL_ORG_COOKIE);

    if (!siteName || siteName === 'false') return null;

    return cachedLookup(`site:${siteName}`, () => findOrganizationBySiteName(siteName));
  }

  if (isCustomOrgSiteHost(hostUrl, { appHost: config.appHost, firstPartyHosts: config.firstPartyHosts })) {
    return cachedLookup(`domain:${hostUrl.hostname}`, () => findOrganizationByCustomDomain(hostUrl.hostname));
  }

  const subdomain = getOrgSiteSubdomain(hostUrl, config.appHost);

  if (!subdomain || blockedSubdomain.includes(subdomain) || config.appSubdomains.includes(subdomain)) return null;

  return cachedLookup(`site:${subdomain}`, () => findOrganizationBySiteName(subdomain));
}

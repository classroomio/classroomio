import {
  SITES_FALLBACK_HEADER,
  hasPlatformSessionCookie,
  isSitesOnlyPath,
  isSitesPath
} from '../../../packages/utils/src/functions/site-routing';

interface SitesRouteInput {
  host: string;
  adminHost: string;
  sitesUpstreamHost: string | undefined;
  method: string;
  pathname: string;
  cookieHeader: string | null;
}

/**
 * Whether a request on a non-API host should be tried against apps/sites first. Only GET and HEAD qualify because the
 * request is retried against the dashboard when the org has no published site, and a body can only be sent once.
 */
export function shouldTrySites({
  host,
  adminHost,
  sitesUpstreamHost,
  method,
  pathname,
  cookieHeader
}: SitesRouteInput): boolean {
  if (!sitesUpstreamHost || host === adminHost) return false;
  if (method !== 'GET' && method !== 'HEAD') return false;

  return isSitesPath(pathname, hasPlatformSessionCookie(cookieHeader));
}

/**
 * Whether the dashboard should answer instead of a sites response. apps/sites answers 404 with the fallback header
 * when the org has no published site, so the dashboard can serve the platform page that used to live at that path.
 * Sites-only prefixes never fall back because the dashboard has no route under them.
 */
export function shouldFallBackToDashboard(pathname: string, sitesResponse: Response): boolean {
  if (sitesResponse.status !== 404) return false;
  if (isSitesOnlyPath(pathname)) return false;

  return sitesResponse.headers.has(SITES_FALLBACK_HEADER);
}

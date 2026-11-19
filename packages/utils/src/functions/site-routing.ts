import { SITE_RESERVED_SLUGS } from '../constants/site';

export const SITES_ASSET_PREFIX = '/_site/';
export const SITES_PREVIEW_PREFIX = '/_site-preview/';
export const SITES_EMBED_PREFIX = '/_site-embed/';
export const SITES_FALLBACK_HEADER = 'x-cio-site-fallback';

const SITES_ONLY_PREFIXES = [SITES_ASSET_PREFIX, SITES_PREVIEW_PREFIX, SITES_EMBED_PREFIX];
const RESERVED_SEGMENTS: ReadonlySet<string> = new Set(SITE_RESERVED_SLUGS);
export const SITE_CATALOG_SEGMENT = 'courses';
export const SITE_COURSE_SEGMENT = 'course';

const SITES_DISCOVERY_PATHS: ReadonlySet<string> = new Set(['/sitemap.xml', '/robots.txt']);

/**
 * Whether a request carries a platform session cookie. A cookie named only `classroomio_locale` is a language
 * preference, not a session.
 */
export function hasPlatformSessionCookie(cookieHeader: string | null | undefined): boolean {
  if (!cookieHeader) return false;

  return cookieHeader
    .split(';')
    .map((entry) => entry.split('=')[0]?.trim() ?? '')
    .some((name) => name.includes('classroomio') && name !== 'classroomio_locale');
}

/**
 * Prefixes that only apps/sites serves (its assets, the draft preview and the HTML block frame). They are routed to
 * apps/sites on every host because no platform route can start with them.
 */
export function isSitesOnlyPath(pathname: string): boolean {
  return SITES_ONLY_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

/**
 * The platform pages apps/sites renders from system pages when an org has published a site: the course catalogue
 * `/courses` and one course `/course/:slug`. Deeper paths (`/course/:slug/enroll`, `/course/:slug/lesson/...`) are not
 * included and stay with the dashboard. An org without a published site gets the fallback response and the dashboard
 * serves these paths as before.
 */
export function getSiteCoursePathKind(pathname: string): 'catalog' | 'course' | null {
  const segments = pathname.split('/').filter(Boolean);
  const first = segments[0]?.toLowerCase();

  if (first === SITE_CATALOG_SEGMENT && segments.length === 1) return 'catalog';

  if (first === SITE_COURSE_SEGMENT && segments.length === 2 && !segments[1]!.startsWith('_')) return 'course';

  return null;
}

/**
 * Whether a request on an org host belongs to apps/sites. Sites-only prefixes and the per-org `/sitemap.xml` and
 * `/robots.txt` always do, and so do the course catalogue and course pages. Any other path does when its
 * first segment is not reserved by the platform. The home page `/` is left to the dashboard while a session cookie is
 * present so the signed-in student redirect keeps working.
 */
export function isSitesPath(pathname: string, hasSessionCookie: boolean): boolean {
  if (isSitesOnlyPath(pathname) || SITES_DISCOVERY_PATHS.has(pathname)) return true;

  if (getSiteCoursePathKind(pathname)) return true;

  const firstSegment = pathname.replace(/^\/+/, '').split('/')[0]?.toLowerCase() ?? '';

  if (firstSegment === '') return !hasSessionCookie;

  return !firstSegment.startsWith('_') && !RESERVED_SEGMENTS.has(firstSegment);
}

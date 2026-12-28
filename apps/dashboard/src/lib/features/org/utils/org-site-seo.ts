import { KB_SITE_QUERY_STATE_PARAMS, toIsoTimestamp } from '$features/kb/utils/kb-site-seo';

export type SitemapEntry = { loc: string; lastmod?: string | null };

type KbSitemapPage = { slug: string; spaceId?: string | null; updatedAt?: string | null };
type KbSitemapSpace = { id: string; visibility: string };

/** The robots.txt the app host served before academies got their own: every crawler may fetch everything. */
export const APP_ROBOTS_TXT = `User-agent: Googlebot
Disallow: 
User-agent: googlebot-image
Disallow: 
User-agent: googlebot-mobile
Disallow: 
User-agent: MSNBot
Disallow: 
User-agent: Slurp
Disallow: 
User-agent: yahoo-mmcrawler
Disallow: 
User-agent: yahoo-blogs/v3.9
Disallow: 
User-agent: *
Disallow: 
Disallow: /cgi-bin/
`;

/** First path segments on an academy host that are the app, sign-in or enrollment, never content to index. */
const ORG_SITE_PRIVATE_SEGMENTS = [
  'api',
  'auth-failed',
  'claim',
  'cohorts',
  'forgot',
  'home',
  'invite',
  'join-academy',
  'lms',
  'login',
  'logout',
  'oauth',
  'onboarding',
  'org',
  'organizations',
  'paths',
  'reset',
  'signup',
  'student-home',
  'verify-email-error',
  'widget-preview',
  'widgets'
];

/** Rules that match one path segment and what is under it, but not longer segments that start the same way. */
function segmentRules(segment: string): string[] {
  return [`/${segment}$`, `/${segment}/`, `/${segment}?`];
}

/**
 * robots.txt for an academy host: the site, its courses and its help site are open, the app, sign-in, enrollment
 * and search or ask result URLs are not. With help-site indexing off, the help site is disallowed too.
 */
export function buildOrgSiteRobotsTxt(params: {
  origin: string;
  kbSitePath: string | null;
  kbSearchIndexing: boolean;
}) {
  const disallowed = [
    ...ORG_SITE_PRIVATE_SEGMENTS.flatMap(segmentRules),
    '/courses/',
    '/course/*/enroll',
    '/learning-paths/*/enroll',
    ...KB_SITE_QUERY_STATE_PARAMS.flatMap((param) => [`/*?${param}=`, `/*&${param}=`])
  ];

  if (params.kbSitePath && !params.kbSearchIndexing) {
    disallowed.push(...segmentRules(params.kbSitePath));
  }

  const lines = ['User-agent: *', 'Allow: /', ...disallowed.map((rule) => `Disallow: ${rule}`)];

  return `${lines.join('\n')}\n\nSitemap: ${params.origin}/sitemap.xml\n`;
}

/**
 * Sitemap entries for an academy's help site: the home and every page in a public ("Anyone") space, newest edit
 * as the home's lastmod. Pass the site as an anonymous reader loads it; members-only, team, draft and template
 * pages are never listed, and nothing is listed when the academy turned indexing off.
 */
export function listKbSitemapEntries(params: {
  origin: string;
  basePath: string;
  searchIndexing: boolean;
  readerScope: string;
  pages: KbSitemapPage[];
  spaces: KbSitemapSpace[];
}): SitemapEntry[] {
  if (!params.searchIndexing || params.readerScope !== 'anonymous') return [];

  const publicSpaceIds = new Set(
    params.spaces.filter((space) => space.visibility === 'anyone').map((space) => space.id)
  );
  const publicPages = params.pages.filter((page) => Boolean(page.spaceId) && publicSpaceIds.has(page.spaceId!));
  const pageEntries = publicPages.map((page) => ({
    loc: new URL(`${params.basePath}/${encodeURIComponent(page.slug)}`, params.origin).href,
    lastmod: toIsoTimestamp(page.updatedAt)
  }));
  const newestEdit = pageEntries
    .map((entry) => entry.lastmod)
    .filter((lastmod): lastmod is string => Boolean(lastmod))
    .sort()
    .at(-1);
  const homeEntry = { loc: new URL(params.basePath, params.origin).href, lastmod: newestEdit ?? null };

  return [homeEntry, ...pageEntries];
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** A sitemaps.org urlset document. */
export function buildSitemapXml(entries: SitemapEntry[]): string {
  const urls = entries.map((entry) => {
    const lastmod = entry.lastmod ? `<lastmod>${escapeXml(entry.lastmod)}</lastmod>` : '';

    return `  <url><loc>${escapeXml(entry.loc)}</loc>${lastmod}</url>`;
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    ''
  ].join('\n');
}

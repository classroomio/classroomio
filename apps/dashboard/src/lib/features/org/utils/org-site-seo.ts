import { toIsoTimestamp } from '$features/kb/utils/kb-site-seo';
import { getKbSiteSpacePath } from '$features/kb/utils/kb-site-utils';

export type SitemapEntry = { loc: string; lastmod?: string | null };

type KbSitemapPage = { slug: string; spaceId?: string | null; updatedAt?: string | null };
type KbSitemapSpace = { id: string; slug: string; visibility: string };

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
 * robots.txt for an academy host: the site, its courses and its help site are open, and the app, sign-in and
 * enrollment are not. Help pages and search or ask result URLs stay crawlable even when they must not be indexed,
 * because a crawler only sees their `noindex` tag when it may fetch them.
 */
export function buildOrgSiteRobotsTxt(origin: string) {
  const disallowed = [
    ...ORG_SITE_PRIVATE_SEGMENTS.flatMap(segmentRules),
    '/courses/',
    '/course/*/enroll',
    '/learning-paths/*/enroll'
  ];
  const lines = ['User-agent: *', 'Allow: /', ...disallowed.map((rule) => `Disallow: ${rule}`)];

  return `${lines.join('\n')}\n\nSitemap: ${origin}/sitemap.xml\n`;
}

function newestLastmod(entries: SitemapEntry[]): string | null {
  const lastmods = entries.map((entry) => entry.lastmod).filter((lastmod): lastmod is string => Boolean(lastmod));

  return lastmods.sort().at(-1) ?? null;
}

/**
 * Sitemap entries for an academy's help site: the home, each public ("Anyone") space that has pages, and every page
 * in a public space, with the newest edit as the lastmod of the home and of each space. Pass the site as an anonymous reader loads it; members-only, team, draft and template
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
  const pageEntries = publicPages.map((page) => {
    const pageUrl = new URL(`${params.basePath}/${encodeURIComponent(page.slug)}`, params.origin);
    const lastmod = toIsoTimestamp(page.updatedAt);

    return { loc: pageUrl.href, lastmod };
  });
  const homeUrl = new URL(params.basePath, params.origin);
  const homeEntry = { loc: homeUrl.href, lastmod: newestLastmod(pageEntries) };
  const spaceEntries = params.spaces
    .filter((space) => publicSpaceIds.has(space.id))
    .flatMap((space) => {
      const spacePageEntries = pageEntries.filter((_, pageIndex) => publicPages[pageIndex].spaceId === space.id);
      if (spacePageEntries.length === 0) return [];

      const spaceUrl = new URL(getKbSiteSpacePath(params.basePath, space.slug), params.origin);

      return [{ loc: spaceUrl.href, lastmod: newestLastmod(spacePageEntries) }];
    });

  return [homeEntry, ...spaceEntries, ...pageEntries];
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

import type { Cookies } from '@sveltejs/kit';
import { classroomio, type InferResponseType } from '$lib/utils/services/api';
import { safeServerApi } from '$lib/utils/services/api/server';
import { getOrgSiteInfo } from '$features/app/layout-setup';
import { loadCrawlerKbSite } from '$features/kb/utils/kb-site.server';
import { getKbSiteBasePath } from '$features/kb/utils/kb-site-utils';
import { toIsoTimestamp } from '$features/kb/utils/kb-site-seo';
import {
  APP_ROBOTS_TXT,
  buildOrgSiteRobotsTxt,
  buildSitemapXml,
  listKbSitemapEntries,
  type SitemapEntry
} from './org-site-seo';

type GetPublicCoursesRequest = typeof classroomio.organization.courses.public.$get;
type GetPublicCoursesSuccess = Extract<InferResponseType<GetPublicCoursesRequest>, { success: true }>;

const SITEMAP_COURSE_LIMIT = 100;

async function resolveSiteName(url: URL, cookies: Cookies): Promise<string | null> {
  const orgSiteInfo = await getOrgSiteInfo(url, cookies);
  if (!orgSiteInfo.isOrgSite || !orgSiteInfo.org) return null;

  return orgSiteInfo.orgSiteName || orgSiteInfo.org.siteName || null;
}

/** The academy's published, non-private courses, as an anonymous visitor sees them in the catalog. */
async function listCourseSitemapEntries(siteName: string, origin: string): Promise<SitemapEntry[]> {
  const result = await safeServerApi<GetPublicCoursesSuccess>(() =>
    classroomio.organization.courses.public.$get({
      query: { siteName, page: '1', limit: String(SITEMAP_COURSE_LIMIT) }
    })
  );
  if (!result.ok) return [];

  return result.body.data.courses
    .filter((course) => Boolean(course.slug))
    .map((course) => ({
      loc: new URL(`/course/${encodeURIComponent(course.slug!)}`, origin).href,
      lastmod: toIsoTimestamp(course.updatedAt)
    }));
}

/**
 * The sitemap for the academy on this host: its landing page, course catalog and courses, and its public help
 * pages. Returns null on a host that is not an academy, such as the app itself.
 */
export async function buildOrgSiteSitemap(url: URL, cookies: Cookies): Promise<string | null> {
  const siteName = await resolveSiteName(url, cookies);
  if (!siteName) return null;

  const [kbSite, courseEntries] = await Promise.all([
    loadCrawlerKbSite(siteName),
    listCourseSitemapEntries(siteName, url.origin)
  ]);
  const kbEntries = kbSite
    ? listKbSitemapEntries({
        origin: url.origin,
        basePath: getKbSiteBasePath(kbSite.settings),
        searchIndexing: kbSite.settings.features.searchIndexing,
        readerScope: kbSite.readerScope,
        pages: kbSite.pages,
        spaces: kbSite.spaces
      })
    : [];
  const siteEntries: SitemapEntry[] = [
    { loc: new URL('/', url.origin).href },
    { loc: new URL('/courses', url.origin).href }
  ];

  return buildSitemapXml([...siteEntries, ...courseEntries, ...kbEntries]);
}

/** robots.txt for this host: the academy's rules on an academy host, the app's open rules everywhere else. */
export async function buildRobotsTxt(url: URL, cookies: Cookies): Promise<string> {
  const siteName = await resolveSiteName(url, cookies);
  if (!siteName) return APP_ROBOTS_TXT;

  const kbSite = await loadCrawlerKbSite(siteName);

  return buildOrgSiteRobotsTxt({
    origin: url.origin,
    kbSitePath: kbSite?.settings.address.path ?? null,
    kbSearchIndexing: kbSite?.settings.features.searchIndexing ?? true
  });
}

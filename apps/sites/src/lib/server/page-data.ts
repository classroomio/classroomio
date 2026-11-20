import type { TPublicSiteCoursePayload, TPublicSitePostPayload } from '@cio/utils/validation/site';

import type { SiteOrganization } from './api';
import type { SitePagePayload } from './site-request';
import { mapSiteBlockData, toPostItem } from '$lib/site/map-data';
import { buildJsonLd, buildPageMeta, buildPostJsonLd, buildPostMeta, serializeJsonLd, siteName } from '$lib/site/seo';
import type { SitePostViewData, SiteViewData, SiteViewTracking } from '$lib/site/types';

interface PageDataInput {
  payload: SitePagePayload;
  org: SiteOrganization;
  origin: string;
  url: URL;
  course?: TPublicSiteCoursePayload | null;
}

function trackingFor(payload: SitePagePayload, course: TPublicSiteCoursePayload | null): SiteViewTracking | null {
  if (course?.course) return { kind: 'course', courseId: course.course.id };

  return payload.page.kind === 'CATALOG' && !payload.isNotFound ? { kind: 'landing' } : null;
}

interface PostDataInput {
  payload: TPublicSitePostPayload;
  org: SiteOrganization;
  origin: string;
}

/**
 * Everything the page component needs, built on the server: the renderer's data blocks, the SEO meta and the JSON-LD.
 * A course page passes its course so the meta and structured data describe the course instead of the template page.
 */
export function buildSiteViewData({ payload, org, origin, url, course = null }: PageDataInput) {
  const seoInput = { payload, orgName: org.name, origin, pathname: url.pathname, course: course?.course ?? null };
  const jsonLd = buildJsonLd(seoInput);
  const view: SiteViewData = {
    org: { id: org.id, name: org.name, logoUrl: org.avatarUrl ?? undefined },
    chrome: payload.chrome,
    theme: payload.theme,
    postsPath: payload.postsPath,
    page: {
      id: payload.page.id,
      kind: payload.page.kind,
      slug: payload.page.slug,
      title: payload.page.title,
      seo: payload.page.seo,
      access: payload.page.access,
      isNotFound: payload.isNotFound,
      document: payload.page.document
    },
    renderData: mapSiteBlockData(payload.page.document, payload.data, url.searchParams, url.pathname),
    course: course?.course ?? null,
    tracking: trackingFor(payload, course),
    origin,
    jsonLd: jsonLd ? serializeJsonLd(jsonLd) : ''
  };

  return { view, meta: buildPageMeta(seoInput), siteName: siteName(seoInput), favicon: org.favicon };
}

/**
 * The same for a post: the article, its related posts, the article meta and the Article JSON-LD.
 */
export function buildPostViewData({ payload, org, origin }: PostDataInput) {
  const seoInput = { payload, orgName: org.name, origin };
  const jsonLd = buildPostJsonLd(seoInput);
  const { post } = payload;
  const view: SitePostViewData = {
    org: { id: org.id, name: org.name, logoUrl: org.avatarUrl ?? undefined },
    chrome: payload.chrome,
    theme: payload.theme,
    postsPath: payload.postsPath,
    post: {
      title: post.title,
      bodyHtml: post.body,
      cover: post.cover ?? undefined,
      publishedAt: post.publishedAt ?? undefined,
      authorName: post.authorName ?? undefined,
      readMinutes: post.readMinutes,
      tags: post.tags,
      related: payload.related.map(toPostItem)
    },
    origin,
    jsonLd: jsonLd ? serializeJsonLd(jsonLd) : ''
  };

  return { view, meta: buildPostMeta(seoInput), siteName: siteName(seoInput), favicon: org.favicon };
}

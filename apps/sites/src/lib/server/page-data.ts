import type { TPublicSiteCoursePayload } from '@cio/utils/validation/site';

import type { SiteOrganization } from './api';
import type { SitePagePayload } from './site-request';
import { mapSiteBlockData } from '$lib/site/map-data';
import { buildJsonLd, buildPageMeta, serializeJsonLd, siteName } from '$lib/site/seo';
import type { SiteViewData, SiteViewTracking } from '$lib/site/types';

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

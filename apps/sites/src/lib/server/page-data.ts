import type { SiteOrganization } from './api';
import type { SitePagePayload } from './site-request';
import { mapSiteBlockData } from '$lib/site/map-data';
import { buildJsonLd, buildPageMeta, serializeJsonLd, siteName } from '$lib/site/seo';
import type { SiteViewData } from '$lib/site/types';

interface PageDataInput {
  payload: SitePagePayload;
  org: SiteOrganization;
  origin: string;
  url: URL;
}

/**
 * Everything the page component needs, built on the server: the renderer's data blocks, the SEO meta and the JSON-LD.
 */
export function buildSiteViewData({ payload, org, origin, url }: PageDataInput) {
  const seoInput = { payload, orgName: org.name, origin, pathname: url.pathname };
  const jsonLd = buildJsonLd(seoInput);
  const view: SiteViewData = {
    org: { id: org.id, name: org.name, logoUrl: org.avatarUrl ?? undefined },
    chrome: payload.chrome,
    theme: payload.theme,
    page: {
      id: payload.page.id,
      slug: payload.page.slug,
      title: payload.page.title,
      seo: payload.page.seo,
      access: payload.page.access,
      isNotFound: payload.isNotFound,
      document: payload.page.document
    },
    renderData: mapSiteBlockData(payload.page.document, payload.data, url.searchParams, url.pathname),
    origin,
    jsonLd: jsonLd ? serializeJsonLd(jsonLd) : ''
  };

  return { view, meta: buildPageMeta(seoInput), siteName: siteName(seoInput), favicon: org.favicon };
}

import type { TPublicSitePostPayload } from '@cio/utils/validation/site';

import type { SiteOrganization } from './api';
import type { SitePagePayload } from './site-request';
import { mapSiteBlockData, toPostItem } from '$lib/site/map-data';
import { buildJsonLd, buildPageMeta, buildPostJsonLd, buildPostMeta, serializeJsonLd, siteName } from '$lib/site/seo';
import type { SitePostViewData, SiteViewData } from '$lib/site/types';

interface PageDataInput {
  payload: SitePagePayload;
  org: SiteOrganization;
  origin: string;
  url: URL;
}

interface PostDataInput {
  payload: TPublicSitePostPayload;
  org: SiteOrganization;
  origin: string;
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
    postsPath: payload.postsPath,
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

import type { MetaTagsProps } from 'svelte-meta-tags';
import { loadPublicKbPage, loadPublicKbSite } from '$features/kb/utils/kb-site.server';
import { resolveKbSiteChrome } from '$features/kb/utils/kb-site-chrome';
import { error } from '@sveltejs/kit';

export const load = async ({ params, parent, url, cookies }) => {
  const { org, orgSiteName } = await parent();

  const siteName = orgSiteName || org?.siteName;
  if (!siteName) {
    throw error(404, 'Page not found');
  }

  const [site, kbPage] = await Promise.all([
    loadPublicKbSite(siteName, cookies),
    loadPublicKbPage(siteName, params.slug, cookies)
  ]);
  if (!site || !kbPage) {
    throw error(404, 'Page not found');
  }

  const pageUrl = new URL(`/kb/${kbPage.slug}`, url.origin).href;
  const description = kbPage.plainText.slice(0, 160);

  const pageMetaTags = Object.freeze({
    title: kbPage.title,
    description,
    canonical: pageUrl,
    openGraph: {
      type: 'article',
      url: pageUrl,
      title: kbPage.title,
      description
    }
  }) satisfies MetaTagsProps;

  const chrome = resolveKbSiteChrome(org?.landingpage, site.settings);

  return { org, site, kbPage, pageMetaTags, ...chrome };
};

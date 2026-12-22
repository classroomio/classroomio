import type { MetaTagsProps } from 'svelte-meta-tags';
import { loadPublicKbSite } from '$features/kb/utils/kb-site.server';
import { resolveKbSiteChrome } from '$features/kb/utils/kb-site-chrome';
import { error } from '@sveltejs/kit';

export const load = async ({ parent, url, cookies }) => {
  const { org, orgSiteName } = await parent();

  const siteName = orgSiteName || org?.siteName;
  if (!siteName) {
    throw error(404, 'Page not found');
  }

  const site = await loadPublicKbSite(siteName, cookies);
  if (!site) {
    throw error(404, 'Page not found');
  }

  const pageUrl = new URL('/kb', url.origin).href;
  const title = `${site.org.name} Help Center`;

  const pageMetaTags = Object.freeze({
    title,
    canonical: pageUrl,
    openGraph: { type: 'website', url: pageUrl, title }
  }) satisfies MetaTagsProps;

  const chrome = resolveKbSiteChrome(org?.landingpage, site.settings);

  return { org, site, pageMetaTags, ...chrome };
};

import { error } from '@sveltejs/kit';
import { buildOrgSiteSitemap } from '$features/org/utils/org-site-seo.server';

export const GET = async ({ url, cookies }) => {
  const sitemap = await buildOrgSiteSitemap(url, cookies);
  if (!sitemap) {
    throw error(404, 'Not found');
  }

  return new Response(sitemap, {
    headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' }
  });
};

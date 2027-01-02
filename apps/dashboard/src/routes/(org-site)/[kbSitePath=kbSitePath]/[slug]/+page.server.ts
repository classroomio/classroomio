import { loadKbSiteArticle } from '$features/kb/utils/kb-site.server';

export const load = async ({ params, parent, url, cookies }) =>
  loadKbSiteArticle({ parent, url, cookies, sitePath: params.kbSitePath, slug: params.slug });

import { loadKbSiteSpace } from '$features/kb/utils/kb-site.server';

export const load = async ({ params, parent, url, cookies }) =>
  loadKbSiteSpace({ parent, url, cookies, sitePath: params.kbSitePath, spaceSlug: params.spaceSlug });

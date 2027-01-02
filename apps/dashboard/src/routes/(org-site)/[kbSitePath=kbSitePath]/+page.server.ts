import { loadKbSiteHome } from '$features/kb/utils/kb-site.server';

export const load = async ({ params, parent, url, cookies }) => loadKbSiteHome({ parent, url, cookies, sitePath: params.kbSitePath });

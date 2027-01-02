import { redirectToKbSiteAddress } from '$features/kb/utils/kb-site.server';

export const load = async ({ params, parent, url, cookies }) => redirectToKbSiteAddress({ parent, url, cookies, slug: params.slug });

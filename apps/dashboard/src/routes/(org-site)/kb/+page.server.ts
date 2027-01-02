import { redirectToKbSiteAddress } from '$features/kb/utils/kb-site.server';

export const load = async ({ parent, url, cookies }) => redirectToKbSiteAddress({ parent, url, cookies });

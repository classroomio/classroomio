import type { AccountOrg } from '$features/app/types';
import { getOrgPublicUrl } from '$lib/utils/store/org';

export function buildPublicKbPageUrl(org: AccountOrg, slug: string) {
  return getOrgPublicUrl(org, `/kb/${slug}`);
}

/** The origins a link to one of the organization's pages can have: the dashboard's and the help center's. */
export function kbPageLinkOrigins(org: AccountOrg): string[] {
  const publicOrigin = new URL(getOrgPublicUrl(org, '/'), window.location.origin).origin;

  return [...new Set([window.location.origin, publicOrigin])];
}

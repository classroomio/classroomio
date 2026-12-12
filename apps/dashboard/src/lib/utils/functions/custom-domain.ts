import { env } from '$env/dynamic/private';
import { isCustomOrgSiteHost } from '@cio/utils/functions';

/**
 * True when a request arrived on a customer's BYOD domain rather than a host we
 * own. BYOD domains are fronted by Approximated's edge instead of the tenant
 * Worker, so they need proxy-specific response handling.
 */
export function isCustomDomainHost(url: URL): boolean {
  return isCustomOrgSiteHost(url, { appHost: env.PRIVATE_APP_HOST, firstPartyHosts: env.FIRST_PARTY_ORG_SITE_HOSTS });
}

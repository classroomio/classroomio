import { isFirstPartyOrgSiteHost, isLocalOrPrivateHost } from './network';

/**
 * The tenant subdomain of `url` under `appHost` (`acme.example.com` under `example.com` gives `acme`), or null when
 * the host is the app host itself, is outside it, or no app host is configured.
 */
export function getOrgSiteSubdomain(url: URL, appHost: string | undefined): string | null {
  if (!appHost) return null;

  const parts = url.hostname.replace('www.', '').split('.');
  const appHostParts = appHost.split('.');
  const isAppHost = parts.slice(-appHostParts.length).join('.') === appHost;

  if (!isAppHost) return null;

  return parts.length > appHostParts.length ? (parts[0] ?? null) : null;
}

/**
 * True when a request arrived on a customer's own domain rather than a host we own or a local address.
 */
export function isCustomOrgSiteHost(url: URL, config: { appHost?: string; firstPartyHosts?: string }): boolean {
  if (url.host.includes('localhost') || isLocalOrPrivateHost(url.hostname)) return false;

  if (isFirstPartyOrgSiteHost(url.hostname, config.firstPartyHosts)) return true;

  const ownedHosts = [config.appHost || '', 'classroomio.com', 'myclassroomio.com'].filter(Boolean);

  return !ownedHosts.some((host) => url.host.endsWith(host));
}

import { env } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';

export interface SitesConfig {
  apiUrl: string | undefined;
  serverKey: string | undefined;
  appHost: string | undefined;
  appSubdomains: string[];
  firstPartyHosts: string | undefined;
  isSelfHosted: boolean;
  previewOrigins: string[];
}

function splitList(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function getSitesConfig(): SitesConfig {
  return {
    apiUrl: env.PRIVATE_SERVER_URL,
    serverKey: env.PRIVATE_SERVER_KEY,
    appHost: env.PRIVATE_APP_HOST,
    appSubdomains: splitList(env.PRIVATE_APP_SUBDOMAINS),
    firstPartyHosts: env.FIRST_PARTY_ORG_SITE_HOSTS,
    isSelfHosted: publicEnv.PUBLIC_IS_SELFHOSTED === 'true',
    previewOrigins: splitList(env.SITES_PREVIEW_ORIGINS)
  };
}

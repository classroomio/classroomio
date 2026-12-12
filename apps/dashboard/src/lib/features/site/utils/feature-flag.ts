import { dev } from '$app/environment';

const SITE_BUILDER_STORAGE_KEY = 'cio.site-builder';
const SITE_BUILDER_QUERY_PARAM = 'site-builder';

type TSiteBuilderOrg = { settings?: { siteBuilder?: { enabled?: boolean } } | null };

/**
 * Whether Site Builder is on for the org (`organization.settings.siteBuilder.enabled`). In development, opening any
 * dashboard page with `?site-builder=1` also switches it on for this browser and `?site-builder=0` switches it off.
 */
export function isSiteBuilderEnabled(org: TSiteBuilderOrg, url?: URL): boolean {
  if (org.settings?.siteBuilder?.enabled) return true;

  if (!dev || !url || typeof localStorage === 'undefined') return false;

  const fromQuery = url.searchParams.get(SITE_BUILDER_QUERY_PARAM);

  if (fromQuery === '1') localStorage.setItem(SITE_BUILDER_STORAGE_KEY, '1');

  if (fromQuery === '0') localStorage.removeItem(SITE_BUILDER_STORAGE_KEY);

  return localStorage.getItem(SITE_BUILDER_STORAGE_KEY) === '1';
}

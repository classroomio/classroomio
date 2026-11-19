const SITE_BUILDER_STORAGE_KEY = 'cio.site-builder';
const SITE_BUILDER_QUERY_PARAM = 'site-builder';

/**
 * Temporary gate for the Site Builder entry points until the per-org flag ships. Opening any dashboard page with
 * `?site-builder=1` switches it on for this browser, `?site-builder=0` switches it off.
 */
export function isSiteBuilderEnabled(url: URL): boolean {
  const fromQuery = url.searchParams.get(SITE_BUILDER_QUERY_PARAM);

  if (fromQuery === '1') localStorage.setItem(SITE_BUILDER_STORAGE_KEY, '1');

  if (fromQuery === '0') localStorage.removeItem(SITE_BUILDER_STORAGE_KEY);

  return localStorage.getItem(SITE_BUILDER_STORAGE_KEY) === '1';
}

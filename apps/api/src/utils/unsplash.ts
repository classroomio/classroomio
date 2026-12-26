const UNSPLASH_API_HOST = 'api.unsplash.com';
const UNSPLASH_DOWNLOAD_PATH = /^\/photos\/[A-Za-z0-9_-]{1,64}\/download$/;

/**
 * Builds the authorized download-tracking URL for a photo's `links.download_location`.
 * Returns null for anything that is not an Unsplash photo download endpoint, so the API never fetches other hosts.
 */
export function toUnsplashDownloadUrl(downloadLocation: string, clientId: string | undefined): string | null {
  if (!clientId || !URL.canParse(downloadLocation)) return null;

  const url = new URL(downloadLocation);
  const isUnsplashDownload =
    url.protocol === 'https:' &&
    url.hostname === UNSPLASH_API_HOST &&
    !url.port &&
    !url.username &&
    !url.password &&
    UNSPLASH_DOWNLOAD_PATH.test(url.pathname);
  if (!isUnsplashDownload) return null;

  url.hash = '';
  url.searchParams.set('client_id', clientId);

  return url.toString();
}

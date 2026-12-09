const MEDIA_ERROR_NAMES: Record<number, string> = {
  1: 'MEDIA_ERR_ABORTED',
  2: 'MEDIA_ERR_NETWORK',
  3: 'MEDIA_ERR_DECODE',
  4: 'MEDIA_ERR_SRC_NOT_SUPPORTED'
};

const URL_PATTERN = /[a-z][a-z0-9+.-]*:\/\/\S+/gi;
const FILE_EXTENSION_PATTERN = /^[a-z0-9]{1,8}$/;
const MAX_MEDIA_ERROR_MESSAGE_LENGTH = 200;

/**
 * Names an `HTMLMediaElement.error.code` (`MediaError` constants), or `UNKNOWN_MEDIA_ERROR`.
 */
export function getMediaErrorName(code: number | null | undefined): string {
  if (code == null) return 'UNKNOWN_MEDIA_ERROR';

  return MEDIA_ERROR_NAMES[code] ?? 'UNKNOWN_MEDIA_ERROR';
}

/**
 * Returns the lowercased file extension of a URL's last path segment (`mp4`, `m3u8`), or null when
 * there is none. Never returns any part of the host, query or fragment.
 */
export function getUrlFileExtension(url: string | null | undefined): string | null {
  if (!url) return null;

  let pathname: string;
  try {
    pathname = new URL(url, 'https://placeholder.invalid').pathname;
  } catch {
    return null;
  }

  const lastSegment = pathname.split('/').pop() ?? '';
  const dotIndex = lastSegment.lastIndexOf('.');
  if (dotIndex <= 0) return null;

  const extension = lastSegment.slice(dotIndex + 1).toLowerCase();

  return FILE_EXTENSION_PATTERN.test(extension) ? extension : null;
}

/**
 * Strips anything URL-shaped from a browser media error message and caps its length, so it can be
 * sent to error tracking. Returns undefined when nothing is left.
 */
export function sanitizeMediaErrorMessage(message: string | null | undefined): string | undefined {
  if (!message) return undefined;

  const withoutUrls = message.replace(URL_PATTERN, '[url]').replace(/\s+/g, ' ').trim();
  if (!withoutUrls) return undefined;

  return withoutUrls.slice(0, MAX_MEDIA_ERROR_MESSAGE_LENGTH);
}

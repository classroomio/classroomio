/**
 * Callers forward only the parsed file id and resource key, never the caller's URL. Neither can
 * express a host, port or scheme, so the download link rebuilt from them always points at Google.
 */

const DRIVE_HOSTS = new Set(['drive.google.com', 'docs.google.com', 'drive.usercontent.google.com']);
const DRIVE_ID_REGEX = /^[A-Za-z0-9_-]{10,200}$/;
const FILE_PATH_REGEX = /^\/file\/d\/([^/]+)/;

export type TGoogleDriveFileLink = { fileId: string; resourceKey: string | null };

function readHost(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\./, '');
}

function readFileId(url: URL): string | null {
  const fromPath = FILE_PATH_REGEX.exec(url.pathname)?.[1];
  const candidate = fromPath ?? url.searchParams.get('id');

  return candidate && DRIVE_ID_REGEX.test(candidate) ? candidate : null;
}

function readDriveUrl(rawUrl: string): URL | null {
  let url: URL;

  try {
    url = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password) return null;

  return DRIVE_HOSTS.has(readHost(url)) ? url : null;
}

/** True when the link is on a Google Drive host, whether or not it names a file. */
export function isGoogleDriveHostLink(rawUrl: string): boolean {
  return readDriveUrl(rawUrl) !== null;
}

/**
 * The file id and resource key of a Google Drive file link, or null when the URL is not one.
 * Accepts `uc?id=`, `open?id=`, `/file/d/<id>/...` and `drive.usercontent.google.com/download?id=` links.
 */
export function parseGoogleDriveFileLink(rawUrl: string): TGoogleDriveFileLink | null {
  const url = readDriveUrl(rawUrl);
  if (!url) return null;

  const fileId = readFileId(url);
  if (!fileId) return null;

  const rawResourceKey = url.searchParams.get('resourcekey');
  const resourceKey = rawResourceKey && DRIVE_ID_REGEX.test(rawResourceKey) ? rawResourceKey : null;

  return { fileId, resourceKey };
}

/**
 * The direct download link for a Drive file shared with "Anyone with the link". `confirm=t` skips the
 * page Google shows instead of the file when it cannot virus-scan it, which it does for larger files.
 */
export function buildGoogleDriveDownloadUrl(link: TGoogleDriveFileLink): string {
  const url = new URL('https://drive.usercontent.google.com/download');
  url.searchParams.set('id', link.fileId);
  url.searchParams.set('export', 'download');
  url.searchParams.set('confirm', 't');

  if (link.resourceKey) {
    url.searchParams.set('resourcekey', link.resourceKey);
  }

  return url.toString();
}

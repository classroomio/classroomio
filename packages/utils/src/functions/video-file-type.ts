import { ALLOWED_CONTENT_TYPES } from '../validation/constants';

export type TVideoMimeType = (typeof ALLOWED_CONTENT_TYPES)[number];

export const VIDEO_MIME_TYPE_BY_EXTENSION: Record<string, TVideoMimeType> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  avi: 'video/x-msvideo',
  mkv: 'video/x-matroska'
};

export const VIDEO_EXTENSION_BY_MIME_TYPE: Record<TVideoMimeType, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/x-msvideo': 'avi',
  'video/x-matroska': 'mkv'
};

const MIME_TYPE_ALIASES: Record<string, TVideoMimeType> = {
  'application/mp4': 'video/mp4',
  'video/x-m4v': 'video/mp4',
  'video/avi': 'video/x-msvideo',
  'video/msvideo': 'video/x-msvideo',
  'video/matroska': 'video/x-matroska'
};

/** Types a server sends when it does not know what a file is, so the file name has to say. */
const UNSPECIFIC_CONTENT_TYPES = new Set([
  '',
  'application/octet-stream',
  'binary/octet-stream',
  'application/binary',
  'application/download',
  'application/x-download',
  'application/force-download',
  'application/x-force-download'
]);

/** A dictionary entry, never an inherited property such as `constructor`. */
function readOwn(dictionary: Record<string, TVideoMimeType>, key: string): TVideoMimeType | undefined {
  return Object.prototype.hasOwnProperty.call(dictionary, key) ? dictionary[key] : undefined;
}

function isVideoMimeType(value: string): value is TVideoMimeType {
  return (ALLOWED_CONTENT_TYPES as readonly string[]).includes(value);
}

function readExtension(fileName: string): string {
  const lastSegment = fileName.split(/[/\\]/).pop() ?? '';
  const dotIndex = lastSegment.lastIndexOf('.');

  return dotIndex === -1 ? '' : lastSegment.slice(dotIndex + 1).toLowerCase();
}

/**
 * The video type of a download: its declared Content-Type when that is a supported video type. When the
 * server declares no specific type, the extension of the first file name that has a supported video
 * extension. Null otherwise, so a web page at a link ending in `.mp4` is not taken for a video.
 */
export function resolveVideoFileType(
  contentType: string | null | undefined,
  ...fileNames: Array<string | null | undefined>
): TVideoMimeType | null {
  const declared = contentType?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (isVideoMimeType(declared)) return declared;

  const alias = readOwn(MIME_TYPE_ALIASES, declared);
  if (alias) return alias;
  if (!UNSPECIFIC_CONTENT_TYPES.has(declared)) return null;

  for (const fileName of fileNames) {
    const mimeType = fileName ? readOwn(VIDEO_MIME_TYPE_BY_EXTENSION, readExtension(fileName)) : undefined;
    if (mimeType) return mimeType;
  }

  return null;
}

function decodeFileName(encoded: string): string | undefined {
  try {
    return decodeURIComponent(encoded.trim().replace(/^"|"$/g, ''));
  } catch {
    return undefined;
  }
}

function decodeQuotedPairs(value: string): string {
  return value.replace(/\\(.)/g, '$1');
}

/**
 * The file name a Content-Disposition header names, or undefined when it names none. Prefers the encoded
 * `filename*` form, and falls back to the plain one when the encoded name cannot be decoded.
 */
export function readContentDispositionFileName(header: string | null | undefined): string | undefined {
  if (!header) return undefined;

  const encoded = /filename\*\s*=\s*(?:[^';]*'[^';]*')?([^;]+)/i.exec(header)?.[1];
  const decoded = encoded ? decodeFileName(encoded) : undefined;
  if (decoded) return decoded;

  const quoted = /filename\s*=\s*"((?:[^"\\]|\\.)*)"/i.exec(header)?.[1];
  if (quoted !== undefined) return decodeQuotedPairs(quoted);

  const plain = /filename\s*=\s*([^";]+)/i.exec(header)?.[1];

  return plain?.trim() ?? encoded?.trim();
}

/** The last path segment of a URL, decoded, or undefined when the path has none. */
export function readUrlFileName(rawUrl: string): string | undefined {
  try {
    const lastSegment = new URL(rawUrl).pathname.split('/').pop();
    if (!lastSegment) return undefined;

    return decodeURIComponent(lastSegment);
  } catch {
    return undefined;
  }
}

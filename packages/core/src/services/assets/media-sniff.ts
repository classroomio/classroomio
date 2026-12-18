export type TSniffMediaKind = 'video' | 'document' | 'image';

/** Bytes to read before deciding; enough for every signature below. */
export const MEDIA_SNIFF_BYTES = 4096;

const OOXML_TYPES: Record<string, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};
const OLE_TYPES: Record<string, string> = { doc: 'application/msword', xls: 'application/vnd.ms-excel' };
const TEXT_TYPES: Record<string, string> = { csv: 'text/csv', py: 'text/x-python', ipynb: 'application/x-ipynb+json' };
const MP4_BRANDS = new Set(['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'M4V ', 'dash', 'mmp4']);
const IMAGE_BRANDS = new Set(['avif', 'avis', 'heic', 'heix', 'hevc', 'mif1', 'msf1']);
const MARKUP = /^\s*<[a-z!?/]/i;

function startsWith(head: Buffer, bytes: number[], offset = 0) {
  return head.length >= offset + bytes.length && bytes.every((byte, index) => head[offset + index] === byte);
}

function ascii(head: Buffer, start: number, end: number) {
  return head.subarray(start, end).toString('latin1');
}

/** The extension named by the declared type or the file name, used only to tell apart types that share bytes. */
function extensionHint(hint: { declaredType?: string; fileName?: string }, table: Record<string, string>) {
  const declared = hint.declaredType?.split(';')[0]?.trim().toLowerCase();
  const byType = Object.entries(table).find(([, mime]) => mime === declared)?.[0];
  if (byType) return byType;

  const extension = hint.fileName?.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];

  return extension && extension in table ? extension : null;
}

function isPlainText(head: Buffer) {
  if (head.includes(0)) return false;

  try {
    new TextDecoder('utf-8', { fatal: true }).decode(head, { stream: true });
    return true;
  } catch {
    return false;
  }
}

function sniffImage(head: Buffer) {
  if (startsWith(head, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (ascii(head, 0, 6) === 'GIF87a' || ascii(head, 0, 6) === 'GIF89a') return 'image/gif';
  if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 12) === 'WEBP') return 'image/webp';

  return null;
}

/** An ISO media file is a video only when its brands say MP4 or QuickTime; AVIF and HEIC images share the box. */
function sniffFtyp(head: Buffer) {
  const major = ascii(head, 8, 12);
  if (IMAGE_BRANDS.has(major)) return null;
  if (major === 'qt  ') return 'video/quicktime';

  const boxEnd = Math.min(head.readUInt32BE(0), head.length);
  const brands = [major];
  for (let at = 16; at + 4 <= boxEnd; at += 4) brands.push(ascii(head, at, at + 4));

  return brands.some((brand) => MP4_BRANDS.has(brand)) ? 'video/mp4' : null;
}

function sniffVideo(head: Buffer) {
  if (ascii(head, 4, 8) === 'ftyp') return sniffFtyp(head);
  if (startsWith(head, [0x1a, 0x45, 0xdf, 0xa3])) return 'video/x-matroska';
  if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 12) === 'AVI ') return 'video/x-msvideo';

  return null;
}

function sniffDocument(head: Buffer, hint: { declaredType?: string; fileName?: string }) {
  if (ascii(head, 0, 5) === '%PDF-') return 'application/pdf';
  if (startsWith(head, [0x50, 0x4b, 0x03, 0x04])) {
    const extension = extensionHint(hint, OOXML_TYPES);
    return extension ? OOXML_TYPES[extension]! : null;
  }
  if (startsWith(head, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    const extension = extensionHint(hint, OLE_TYPES);
    return extension ? OLE_TYPES[extension]! : null;
  }

  const extension = extensionHint(hint, TEXT_TYPES);
  if (!extension || !isPlainText(head) || MARKUP.test(head.toString('utf8').replace(/^\uFEFF/, ''))) return null;
  if (extension === 'ipynb' && !head.toString('utf8').trimStart().startsWith('{')) return null;

  return TEXT_TYPES[extension]!;
}

/**
 * The MIME type the file's own bytes prove, limited to what lesson uploads accept for that kind; null otherwise.
 * The declared type and file name only choose between formats with the same bytes (docx or xlsx, csv or python),
 * so a server cannot pass off an HTML page or an SVG as an image or a document.
 */
export function sniffMediaType(
  head: Buffer,
  kind: TSniffMediaKind,
  hint: { declaredType?: string; fileName?: string } = {}
): string | null {
  if (kind === 'image') return sniffImage(head);
  if (kind === 'video') return sniffVideo(head);

  return sniffDocument(head, hint);
}

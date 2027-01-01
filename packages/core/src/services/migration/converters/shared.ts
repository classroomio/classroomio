import { createHash } from 'node:crypto';
import { posix } from 'node:path';

import { PackageError, findCaseInsensitiveMatch, parseUntrustedXml } from '@cio/activity-packages';

/** The files of an export whose archive passed the safety checks; converters never see the archive itself. */
export type TExportFiles = {
  /** Every file in the export, by normalized path. */
  paths: string[];
  /** The bytes of one file; throws a PackageError when it is missing or larger than `maxBytes`. */
  readBytes(path: string, maxBytes: number): Promise<Buffer>;
};

/** Why an export cannot be converted, as the code and message its uploaded file fails with. */
export class MigrationConversionError extends Error {
  constructor(
    readonly code: 'UNSUPPORTED_FORMAT' | 'INVALID_EXPORT',
    message: string
  ) {
    super(message);
  }
}

/** Manifests, quiz files and pages are read whole, so each has its own cap. */
export const EXPORT_TEXT_MAX_BYTES = 20 * 1024 * 1024;

export type TXmlNode = Record<string, unknown>;

function localName(key: string) {
  return key.slice(key.indexOf(':') + 1).toLowerCase();
}

export function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return [];

  return Array.isArray(value) ? value : [value];
}

function asNode(value: unknown): TXmlNode {
  return typeof value === 'object' && value !== null ? (value as TXmlNode) : { '#text': value };
}

/** Child elements with this local name, whatever namespace prefix the export used. */
export function children(node: unknown, name: string): TXmlNode[] {
  if (typeof node !== 'object' || node === null) return [];
  const target = name.toLowerCase();

  return Object.entries(node as TXmlNode)
    .filter(([key]) => !key.startsWith('@_') && !key.startsWith('#') && localName(key) === target)
    .flatMap(([, value]) => asArray(value).map(asNode));
}

export function child(node: unknown, ...path: string[]): TXmlNode | undefined {
  let current: unknown = node;
  for (const name of path) {
    current = children(current, name)[0];
    if (!current) return undefined;
  }

  return current as TXmlNode;
}

export function text(node: unknown): string {
  if (node === undefined || node === null) return '';
  if (typeof node !== 'object') return String(node);

  const record = node as TXmlNode;
  if ('#text' in record) return text(record['#text']);

  return Object.entries(record)
    .filter(([key]) => !key.startsWith('@_'))
    .flatMap(([, value]) => asArray(value).map((item) => text(item)))
    .join('');
}

export function attr(node: unknown, name: string): string {
  if (typeof node !== 'object' || node === null) return '';
  const target = name.toLowerCase();
  const entry = Object.entries(node as TXmlNode).find(
    ([key]) => key.startsWith('@_') && localName(key.slice(2)) === target
  );

  return entry ? String(entry[1]) : '';
}

/** Elements with this local name anywhere below `node`. */
export function descendants(node: unknown, name: string): TXmlNode[] {
  const found: TXmlNode[] = [];
  const target = name.toLowerCase();
  const visit = (current: unknown) => {
    if (typeof current !== 'object' || current === null) return;
    for (const [key, value] of Object.entries(current as TXmlNode)) {
      if (key.startsWith('@_') || key.startsWith('#')) continue;
      for (const item of asArray(value)) {
        if (localName(key) === target) found.push(asNode(item));
        visit(item);
      }
    }
  };
  visit(node);

  return found;
}

const READ_MESSAGES: Record<string, (path: string) => string> = {
  doctype_rejected: (path) => `"${path}" declares a document type, which exports never need, so it was not read`,
  invalid_xml: (path) => `"${path}" is not valid XML`,
  file_too_large: (path) => `"${path}" is larger than ${EXPORT_TEXT_MAX_BYTES / 1024 / 1024} MB`,
  upload_missing: (path) => `"${path}" is listed in the export but missing from it`
};

function readFailure(error: PackageError, path: string) {
  const message = READ_MESSAGES[error.code] ?? ((file: string) => `"${file}" could not be read`);

  return new MigrationConversionError('INVALID_EXPORT', message(path));
}

const XML_DECLARATION = /^<\?xml[^>]*\?>/;

/** Decodes by byte order mark, then by the encoding the XML declaration or an HTML meta tag names, else as UTF-8. */
export function decodeExportText(bytes: Buffer) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return bytes.subarray(3).toString('utf8');

  const head = bytes.subarray(0, 1024).toString('latin1');
  const label =
    /^<\?xml[^>]*encoding=["']([\w.:-]+)["']/i.exec(head)?.[1] ?? /<meta[^>]+charset=["']?([\w.:-]+)/i.exec(head)?.[1];
  try {
    return new TextDecoder(label ?? 'utf-8').decode(bytes);
  } catch {
    return bytes.toString('utf8');
  }
}

export async function readExportText(files: TExportFiles, path: string): Promise<string> {
  try {
    return decodeExportText(await files.readBytes(path, EXPORT_TEXT_MAX_BYTES));
  } catch (error) {
    if (error instanceof PackageError) throw readFailure(error, path);
    throw error;
  }
}

/**
 * Reads and parses an XML file from the export, with its text; a document type declaration is refused, so no entity
 * is expanded. The text gives document order, which the parsed tree keeps only among elements of the same name.
 */
export async function readExportXmlWithSource(files: TExportFiles, path: string) {
  const source = (await readExportText(files, path)).replace(XML_DECLARATION, '');
  try {
    return { root: parseUntrustedXml(source, EXPORT_TEXT_MAX_BYTES) as TXmlNode, source };
  } catch (error) {
    if (error instanceof PackageError) throw readFailure(error, path);
    throw error;
  }
}

export async function readExportXml(files: TExportFiles, path: string): Promise<TXmlNode> {
  return (await readExportXmlWithSource(files, path)).root;
}

export type TMediaKind = 'image' | 'video' | 'document';

const KIND_BY_EXTENSION: Record<string, TMediaKind> = {
  jpg: 'image',
  jpeg: 'image',
  png: 'image',
  gif: 'image',
  webp: 'image',
  mp4: 'video',
  m4v: 'video',
  mov: 'video',
  mkv: 'video',
  webm: 'video',
  avi: 'video',
  pdf: 'document',
  doc: 'document',
  docx: 'document',
  xls: 'document',
  xlsx: 'document',
  csv: 'document',
  py: 'document',
  ipynb: 'document'
};

const AUDIO_EXTENSIONS = new Set(['mp3', 'm4a', 'wav', 'ogg', 'oga', 'aac', 'flac']);

export function extensionOf(path: string) {
  return /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? '';
}

/** The media kind a lesson upload accepts for this file name, or null when lessons cannot hold it. */
export function mediaKindOf(path: string): TMediaKind | null {
  return KIND_BY_EXTENSION[extensionOf(path)] ?? null;
}

export function isAudioPath(path: string) {
  return AUDIO_EXTENSIONS.has(extensionOf(path));
}

export function isPagePath(path: string) {
  return ['html', 'htm', 'xhtml'].includes(extensionOf(path));
}

export function shortHash(value: string) {
  return createHash('sha256').update(value).digest('hex').slice(0, 24);
}

/** A file inside the export, named by its path, so every use of one file is copied once. */
export function archiveMedia(path: string, kind: TMediaKind, fileName?: string) {
  return {
    archivePath: path,
    kind,
    sourceId: `file-${shortHash(path)}`,
    ...(fileName ? { fileName: fileName.slice(0, 255) } : {})
  };
}

/** `fileName` is set when the archive stores the file under another name (Moodle keeps files under their hash). */
export type TResolvedRef = { path: string; fileName?: string } | { missing: string } | null;

/** Looks up a file of the export by path: exact first, then ignoring case, as exports made on Windows need. */
export function findExportFile(paths: string[], path: string): string | null {
  return findCaseInsensitiveMatch(path.normalize('NFC'), paths);
}

/**
 * Resolves a reference found in the export to one of its files. `base` is the folder of the file that holds the
 * reference, and `roots` maps platform prefixes (such as Canvas `$IMS-CC-FILEBASE$`) to folders. Returns null for
 * anything that is not a file in the export (web addresses, platform links), and `missing` for a path that leaves
 * the export or names no file in it.
 */
export function resolveExportRef(
  paths: string[],
  base: string,
  ref: string,
  roots: Record<string, string> = {}
): TResolvedRef {
  let value = ref.trim().split(/[?#]/)[0] ?? '';
  try {
    value = decodeURIComponent(value);
  } catch {
    // keep the reference as written
  }
  if (!value) return null;

  let from = base;
  for (const [prefix, folder] of Object.entries(roots)) {
    if (value.startsWith(prefix)) {
      from = folder;
      value = value.slice(prefix.length).replace(/^\/+/, '');
    }
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith('//') || value.startsWith('$')) return null;
  if (value.startsWith('/')) return { missing: value };

  const joined = posix.normalize(posix.join(from || '.', value));
  if (joined === '.' || joined === '..' || joined.startsWith('../')) return { missing: value };
  const found = findExportFile(paths, joined);

  return found ? { path: found } : { missing: joined };
}

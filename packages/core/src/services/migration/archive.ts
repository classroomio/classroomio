import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, open, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';

import { PackageError, checkZipEntries, normalizeZipPath, type ZipEntryInfo } from '@cio/activity-packages';
import { Parser, type ReadEntry } from 'tar';
import yauzl, { type Entry } from 'yauzl';

import { fileSha256 } from './package-storage';

export type TMigrationFileFormat = 'json' | 'zip' | 'tar_gz';

/** Limits for an uploaded export, checked before anything is extracted. */
export const MIGRATION_ARCHIVE_LIMITS = {
  maxEntries: 20_000,
  maxRatio: 100,
  maxTotalBytes: 2 * 1024 * 1024 * 1024
};

/** Below this much output the ratio is not judged: tar pads small archives with blocks of zeros. */
const RATIO_FLOOR_BYTES = 10 * 1024 * 1024;

const TAR_FILE_TYPES = new Set(['File', 'OldFile', 'ContiguousFile']);

/** gzip and zstd magic numbers: a tar inside the gzip must not be compressed again. */
const COMPRESSED_MAGIC = [Buffer.from([0x1f, 0x8b]), Buffer.from([0x28, 0xb5, 0x2f, 0xfd])];

const WHITESPACE = new Set([0x20, 0x09, 0x0a, 0x0d]);

/** Reads the format from the bytes, never from the file name; a JSON file may start with a BOM and any JSON whitespace. */
export async function detectMigrationFileFormat(filePath: string): Promise<TMigrationFileFormat | null> {
  const handle = await open(filePath, 'r');
  try {
    const header = Buffer.alloc(512);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    const bytes = header.subarray(0, bytesRead);

    if (bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05)) return 'zip';
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) return 'tar_gz';

    let offset = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
    let chunk = bytes;
    for (let position = 0; ; ) {
      while (offset < chunk.length && WHITESPACE.has(chunk[offset]!)) offset += 1;
      if (offset < chunk.length) return chunk[offset] === 0x7b ? 'json' : null;
      position += chunk.length;
      const next = Buffer.alloc(64 * 1024);
      const read = await handle.read(next, 0, next.length, position);
      if (read.bytesRead === 0) return null;
      chunk = next.subarray(0, read.bytesRead);
      offset = 0;
    }
  } finally {
    await handle.close();
  }
}

/** A checked archive. Files are read by their normalized path and copied out one at a time, capped. */
export type TMigrationArchive = {
  format: 'zip' | 'tar_gz';
  files: string[];
  extract(
    name: string,
    maxBytes: number
  ): Promise<{ filePath: string; byteSize: number; dispose: () => Promise<void> }>;
  close(): Promise<void>;
};

function capBytes(maxBytes: number, onExceed: () => Error) {
  let total = 0;

  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      total += chunk.length;
      callback(total > maxBytes ? onExceed() : null, chunk);
    }
  });
}

function isZipSymlink(entry: Entry) {
  return ((entry.externalFileAttributes >> 16) & 0xf000) === 0xa000;
}

async function openZip(filePath: string, limits: typeof MIGRATION_ARCHIVE_LIMITS): Promise<TMigrationArchive> {
  let zipfile: yauzl.ZipFile;
  try {
    zipfile = await yauzl.openPromise(filePath, { validateEntrySizes: true, autoClose: false });
  } catch {
    throw new PackageError('not_a_zip');
  }

  const infos: ZipEntryInfo[] = [];
  const byName = new Map<string, Entry>();
  try {
    for await (const entry of zipfile.eachEntry()) {
      if (infos.length >= limits.maxEntries) {
        throw new PackageError('too_many_entries', { max: limits.maxEntries });
      }
      const isDirectory = entry.fileName.endsWith('/');
      infos.push({
        name: entry.fileName,
        size: entry.uncompressedSize,
        compressedSize: entry.compressedSize,
        isDirectory,
        isSymlink: isZipSymlink(entry),
        isEncrypted: entry.isEncrypted()
      });
      if (!isDirectory) byName.set(normalizeZipPath(entry.fileName), entry);
    }
    checkZipEntries(infos, limits);
  } catch (error) {
    zipfile.close();
    if (error instanceof PackageError) throw error;
    const message = error instanceof Error ? error.message : '';
    throw new PackageError(
      /absolute path|relative path|invalid characters/i.test(message) ? 'unsafe_path' : 'not_a_zip'
    );
  }

  return {
    format: 'zip',
    files: [...byName.keys()],
    async extract(name, maxBytes) {
      const entry = byName.get(name);
      if (!entry) throw new PackageError('upload_missing', { name });
      if (entry.uncompressedSize > maxBytes) throw new PackageError('file_too_large', { max: maxBytes });

      const dir = await mkdtemp(join(tmpdir(), 'cio-migration-entry-'));
      const dispose = () => rm(dir, { recursive: true, force: true });
      const filePath = join(dir, 'file');
      try {
        await pipeline(
          await zipfile.openReadStreamPromise(entry),
          capBytes(maxBytes, () => new PackageError('file_too_large', { max: maxBytes })),
          createWriteStream(filePath)
        );
        return { filePath, byteSize: (await stat(filePath)).size, dispose };
      } catch (error) {
        await dispose();
        throw error instanceof PackageError ? error : new PackageError('compression_bomb', { name });
      }
    },
    close: async () => zipfile.close()
  };
}

/**
 * Streams a tar.gz through gunzip and the tar parser, handing each entry to `onEntry`. Output is capped at the total
 * limit plus header room, and judged against the compressed size once past the ratio floor. Content compressed again
 * inside the gzip is refused, and the parser never decompresses anything itself.
 */
async function readTarGz(
  filePath: string,
  limits: typeof MIGRATION_ARCHIVE_LIMITS,
  onEntry: (entry: ReadEntry) => Promise<void> | void
) {
  const compressed = (await stat(filePath)).size;
  const maxOutput = limits.maxTotalBytes + limits.maxEntries * 1024 + 1024 * 1024;
  let output = 0;
  let head = Buffer.alloc(0);
  let failure: Error | null = null;

  const parser = new Parser({ strict: true, zstd: false });
  const pending: Promise<void>[] = [];
  parser.on('entry', (entry: ReadEntry) => {
    const work = Promise.resolve()
      .then(() => onEntry(entry))
      .catch((error: Error) => {
        failure ??= error;
        entry.resume();
      });
    pending.push(work);
  });
  const parsed = new Promise<void>((resolve, reject) => {
    parser.on('end', resolve);
    parser.on('error', reject);
  });

  const meter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      if (head.length < 4) {
        head = Buffer.concat([head, chunk]).subarray(0, 4);
        if (
          COMPRESSED_MAGIC.some((magic) => head.length >= magic.length && head.subarray(0, magic.length).equals(magic))
        ) {
          return callback(new PackageError('compression_bomb', { nested: true }));
        }
      }
      output += chunk.length;
      if (output > maxOutput) return callback(new PackageError('total_too_large', { max: limits.maxTotalBytes }));
      if (output > RATIO_FLOOR_BYTES && output > compressed * limits.maxRatio) {
        return callback(new PackageError('compression_bomb', { ratio: limits.maxRatio }));
      }
      if (failure) return callback(failure);
      callback(null, chunk);
    }
  });
  const sink = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      if (parser.write(chunk)) callback();
      else parser.once('drain', () => callback());
    },
    final(callback) {
      parser.end();
      parsed.then(() => callback(), callback);
    }
  });

  try {
    await pipeline(createReadStream(filePath), createGunzip(), meter, sink);
  } catch (error) {
    if (error instanceof PackageError) throw error;
    if (failure) throw failure;
    throw new PackageError('not_a_zip');
  }
  await Promise.all(pending);
  if (failure) throw failure;
}

async function openTarGz(filePath: string, limits: typeof MIGRATION_ARCHIVE_LIMITS): Promise<TMigrationArchive> {
  const infos: ZipEntryInfo[] = [];
  await readTarGz(filePath, limits, (entry) => {
    if (infos.length >= limits.maxEntries) throw new PackageError('too_many_entries', { max: limits.maxEntries });
    if (entry.type === 'SymbolicLink' || entry.type === 'Link') {
      throw new PackageError('symlink_rejected', { name: entry.path });
    }
    if (entry.type !== 'Directory' && !TAR_FILE_TYPES.has(entry.type)) {
      throw new PackageError('unsafe_path', { name: entry.path, type: entry.type });
    }
    infos.push({ name: entry.path, size: entry.size, compressedSize: 0, isDirectory: entry.type === 'Directory' });
    entry.resume();
  });
  checkZipEntries(infos, limits);

  const files = infos.filter((info) => !info.isDirectory).map((info) => normalizeZipPath(info.name));
  const dir = await mkdtemp(join(tmpdir(), 'cio-migration-archive-'));
  const extracted = new Map<string, { filePath: string; byteSize: number }>();
  let nextFile = 0;
  try {
    await readTarGz(filePath, limits, async (entry) => {
      if (!TAR_FILE_TYPES.has(entry.type)) return void entry.resume();

      const target = join(dir, String(nextFile++));
      await pipeline(
        entry,
        capBytes(entry.size, () => new PackageError('total_too_large')),
        createWriteStream(target)
      );
      extracted.set(normalizeZipPath(entry.path), { filePath: target, byteSize: entry.size });
    });
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }

  return {
    format: 'tar_gz',
    files,
    async extract(name, maxBytes) {
      const file = extracted.get(name);
      if (!file) throw new PackageError('upload_missing', { name });
      if (file.byteSize > maxBytes) throw new PackageError('file_too_large', { max: maxBytes });

      return { ...file, dispose: async () => {} };
    },
    close: () => rm(dir, { recursive: true, force: true })
  };
}

/**
 * Opens an uploaded zip or tar.gz after its safety checks pass: entry count, compression ratio, total size, no
 * absolute or `..` paths, no links, devices or other special entries, no encrypted entries, and no tar.gz compressed
 * twice. Nothing is written to disk before the checks pass, and nothing from the archive is ever executed.
 */
export async function openMigrationArchive(
  filePath: string,
  format: 'zip' | 'tar_gz',
  limits = MIGRATION_ARCHIVE_LIMITS
): Promise<TMigrationArchive> {
  return format === 'zip' ? openZip(filePath, limits) : openTarGz(filePath, limits);
}

/** An upload that is not the file analyzed for its run. */
export class MigrationUploadRefused extends Error {
  constructor(
    readonly code: 'UPLOAD_CHANGED' | 'UPLOAD_NOT_ANALYZED' | 'UPLOAD_NOT_ARCHIVE',
    message: string
  ) {
    super(message);
  }
}

export type TPinnedUpload = { storageKey: string | null; sha256: string | null };

/** Opens an uploaded file's copy only while its bytes match the sha256 saved at analysis; the safety checks run again. */
export async function openMigrationUpload(
  upload: TPinnedUpload,
  download: (key: string) => Promise<{ filePath: string; dispose: () => Promise<void> }>
): Promise<TMigrationArchive> {
  if (!upload.storageKey || !upload.sha256) {
    throw new MigrationUploadRefused('UPLOAD_NOT_ANALYZED', 'The run has no analyzed upload to read files from');
  }

  const file = await download(upload.storageKey);
  try {
    if ((await fileSha256(file.filePath)) !== upload.sha256) {
      throw new MigrationUploadRefused(
        'UPLOAD_CHANGED',
        'The uploaded file changed after it was analyzed; upload it again'
      );
    }
    const format = await detectMigrationFileFormat(file.filePath);
    if (format !== 'zip' && format !== 'tar_gz') {
      throw new MigrationUploadRefused(
        'UPLOAD_NOT_ARCHIVE',
        'The package refers to files in an archive, but the upload is not one'
      );
    }
    const archive = await openMigrationArchive(file.filePath, format);

    return {
      ...archive,
      close: async () => {
        try {
          await archive.close();
        } finally {
          await file.dispose();
        }
      }
    };
  } catch (error) {
    await file.dispose();
    throw error;
  }
}

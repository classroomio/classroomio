import { inflateRawSync } from 'node:zlib';

const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const CENTRAL_DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_FILE_HEADER = 0x04034b50;
const ZIP64_MARKER = 0xffffffff;
const STORED = 0;
const DEFLATED = 8;

export class ZipBudgetError extends Error {}

function findEndOfCentralDirectory(buffer: Buffer): number {
  const earliest = Math.max(0, buffer.length - 22 - 0xffff);

  for (let offset = buffer.length - 22; offset >= earliest; offset--) {
    if (buffer.readUInt32LE(offset) === END_OF_CENTRAL_DIRECTORY) return offset;
  }

  throw new ZipBudgetError('Not a zip archive');
}

function entryDataOffset(buffer: Buffer, localHeaderOffset: number): number {
  if (localHeaderOffset + 30 > buffer.length || buffer.readUInt32LE(localHeaderOffset) !== LOCAL_FILE_HEADER) {
    throw new ZipBudgetError('Invalid zip entry');
  }

  const nameLength = buffer.readUInt16LE(localHeaderOffset + 26);
  const extraLength = buffer.readUInt16LE(localHeaderOffset + 28);

  return localHeaderOffset + 30 + nameLength + extraLength;
}

/**
 * Throws `ZipBudgetError` unless every entry of the zip archive in `buffer` decompresses to at most
 * `maxBytes` in total. Each entry is inflated with an output cap, so an archive that lies about its sizes
 * is rejected without being expanded in full.
 */
export function assertZipExpandsWithin(buffer: Buffer, maxBytes: number): void {
  if (buffer.length < 22) throw new ZipBudgetError('Not a zip archive');

  const end = findEndOfCentralDirectory(buffer);
  const entryCount = buffer.readUInt16LE(end + 10);
  let offset = buffer.readUInt32LE(end + 16);
  let expanded = 0;

  for (let entry = 0; entry < entryCount; entry++) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== CENTRAL_DIRECTORY_ENTRY) {
      throw new ZipBudgetError('Invalid zip central directory');
    }

    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);
    if (compressedSize === ZIP64_MARKER || localHeaderOffset === ZIP64_MARKER) {
      throw new ZipBudgetError('Zip64 archives are not supported');
    }

    const dataStart = entryDataOffset(buffer, localHeaderOffset);
    const data = buffer.subarray(dataStart, dataStart + compressedSize);
    const remaining = maxBytes - expanded;

    if (method === STORED) {
      expanded += data.length;
    } else if (method === DEFLATED) {
      try {
        expanded += inflateRawSync(data, { maxOutputLength: remaining + 1 }).length;
      } catch {
        throw new ZipBudgetError('Zip entry expands past the size limit or is corrupt');
      }
    } else {
      throw new ZipBudgetError(`Unsupported zip compression method ${method}`);
    }

    if (expanded > maxBytes) throw new ZipBudgetError('Zip archive expands past the size limit');

    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    offset += 46 + nameLength + extraLength + commentLength;
  }
}

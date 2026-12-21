import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

import { getStorageConfig } from '../../config/storage';
import { getFromS3, uploadToS3 } from '../../utils/s3';

/** Packages hold student emails, so they live in the private documents bucket under their own prefix. */
export const MIGRATION_STORAGE_PREFIX = 'migrations/';

export function isMigrationStorageKey(key: string) {
  return key.startsWith(MIGRATION_STORAGE_PREFIX);
}

/**
 * Stores a package for its run and returns the key. The random last segment is never returned by the API, so the
 * key cannot be guessed from the organization and run ids.
 */
export async function storeMigrationPackage(organizationId: string, runId: string, pkg: unknown): Promise<string> {
  const key = `${MIGRATION_STORAGE_PREFIX}${organizationId}/${runId}/${randomUUID()}.json`;
  const result = await uploadToS3({
    Bucket: getStorageConfig().bucketDocuments,
    Key: key,
    Body: JSON.stringify(pkg),
    ContentType: 'application/json'
  });
  if (!result.success) throw new Error('Failed to store the migration package');

  return key;
}

export async function readMigrationPackage(organizationId: string, runId: string, key: string): Promise<unknown> {
  const expectedPrefix = `${MIGRATION_STORAGE_PREFIX}${organizationId}/${runId}/`;
  if (!key.startsWith(expectedPrefix)) throw new Error('Migration package key is outside its run');

  const result = await getFromS3({ Bucket: getStorageConfig().bucketDocuments, Key: key });
  if (!result.success || !result.data?.Body) throw new Error('Failed to read the migration package');

  return JSON.parse(await result.data.Body.transformToString());
}

/** Where an organization's uploaded migration file is stored; the upload id is random and never reused. */
export function migrationUploadKey(organizationId: string, uploadId: string) {
  return `${MIGRATION_STORAGE_PREFIX}${organizationId}/uploads/${uploadId}`;
}

export async function fileSha256(filePath: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(filePath), hash);

  return hash.digest('hex');
}

/** Copies an analyzed upload to a key of its run, which no upload link can write to, and returns its sha256. */
export async function pinMigrationUpload(organizationId: string, runId: string, filePath: string) {
  const [sha256, { size }] = await Promise.all([fileSha256(filePath), stat(filePath)]);
  const key = `${MIGRATION_STORAGE_PREFIX}${organizationId}/${runId}/${randomUUID()}.upload`;
  const body = createReadStream(filePath);
  try {
    const result = await uploadToS3({
      Bucket: getStorageConfig().bucketDocuments,
      Key: key,
      Body: body,
      ContentLength: size,
      ContentType: 'application/octet-stream'
    });
    if (!result.success) throw new Error('Failed to store the migration upload');
  } finally {
    body.destroy();
  }

  return { key, sha256 };
}

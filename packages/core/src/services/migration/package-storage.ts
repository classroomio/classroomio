import { randomUUID } from 'node:crypto';

import { getStorageConfig } from '../../config/storage';
import { uploadToS3 } from '../../utils/s3';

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

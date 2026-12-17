import { createOrGetAssetByStorageKey, getActiveAssetBySourceUrl } from '@cio/db/queries/assets';
import type { DbOrTxClient } from '@cio/db/drizzle';
import type { TAsset } from '@cio/db/types';

import { getStorageConfig } from '../../config/storage';
import { headS3ObjectSize } from '../../utils/s3';
import { readOrganizationIdFromFileKey } from '../../utils/upload';

const NANOID_LENGTH = 21;
const MIME_TYPE_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp'
};

export function canonicalImageUrl(url: string): string {
  return url.split(/[?#]/)[0] ?? url;
}

function readStorageConfig() {
  try {
    return getStorageConfig();
  } catch {
    return null;
  }
}

function readMediaFileKey(url: string): string | null {
  const baseUrl = readStorageConfig()?.mediaPublicBaseUrl?.replace(/\/$/, '');
  if (!baseUrl || !url.startsWith(`${baseUrl}/`)) return null;

  return url.slice(baseUrl.length + 1) || null;
}

function titleFromFileKey(fileKey: string): string {
  const fileName = fileKey.split('/').pop() ?? fileKey;

  return fileName.length > NANOID_LENGTH + 1 ? fileName.slice(NANOID_LENGTH + 1) : fileName;
}

function mimeTypeFromFileKey(fileKey: string): string | null {
  return MIME_TYPE_BY_EXTENSION[fileKey.split('.').pop()?.toLowerCase() ?? ''] ?? null;
}

/**
 * Records an image served from our media storage as an `image` asset in the organization's library, once per URL.
 * @returns the asset, or null when the URL is not a stored image of this organization or its file is missing.
 */
export async function registerImageAsset(
  input: { organizationId: string; profileId: string | null; url: string },
  dbClient?: DbOrTxClient
): Promise<TAsset | null> {
  const url = canonicalImageUrl(input.url);
  const fileKey = readMediaFileKey(url);
  if (!fileKey) return null;

  const ownerOrganizationId = readOrganizationIdFromFileKey(fileKey);
  if (ownerOrganizationId && ownerOrganizationId !== input.organizationId) return null;

  const existing = await getActiveAssetBySourceUrl(input.organizationId, 'upload', url, dbClient);
  if (existing) return existing;

  const mimeType = mimeTypeFromFileKey(fileKey);
  const byteSize = await headS3ObjectSize(readStorageConfig()!.bucketMedia, fileKey);
  if (!mimeType || !byteSize) return null;

  return createOrGetAssetByStorageKey(
    {
      organizationId: input.organizationId,
      kind: 'image',
      provider: 'upload',
      storageProvider: 's3',
      storageKey: fileKey,
      sourceUrl: url,
      title: titleFromFileKey(fileKey),
      mimeType,
      byteSize,
      isExternal: false,
      status: 'active',
      createdByProfileId: input.profileId
    },
    dbClient
  );
}

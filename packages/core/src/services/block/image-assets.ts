import {
  createOrGetAssetByStorageKey,
  getActiveAssetBySourceUrl,
  getAssetOrganizationIdsByStorageKeys,
  getMeteredBytesByStorageKey
} from '@cio/db/queries/assets';
import { lockAccountRoot } from '@cio/db/queries/limits';
import type { DbOrTxClient } from '@cio/db/drizzle';
import type { TAsset } from '@cio/db/types';

import { getStorageConfig } from '../../config/storage';
import { assertStorageCapacityOrThrow } from '../assets/storage-limit';
import { headS3Object } from '../../utils/s3';
import { readOrganizationIdFromFileKey } from '../../utils/upload';

const NANOID_LENGTH = 21;
const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);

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

async function reserveImageStorage(
  organizationId: string,
  fileKey: string,
  byteSize: number,
  dbClient?: DbOrTxClient
): Promise<void> {
  await lockAccountRoot(organizationId, dbClient);

  const storedBytes = await getMeteredBytesByStorageKey(organizationId, 'upload', fileKey, dbClient);
  await assertStorageCapacityOrThrow(organizationId, Math.max(0, byteSize - storedBytes), dbClient);
}

/**
 * Records an image served from our media storage as an `image` asset in the organization's library, once per URL.
 * @returns the asset, or null when the URL is not a stored image of this organization or its file is missing.
 * @throws AppError 403 STORAGE_LIMIT_REACHED when the image would take the account past its storage limit.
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

  if (!ownerOrganizationId && fileKey.includes('/')) return null;

  if (!ownerOrganizationId) {
    const claimingOrganizationIds = (await getAssetOrganizationIdsByStorageKeys([fileKey])).get(fileKey) ?? [];
    if (claimingOrganizationIds.some((claimantId) => claimantId !== input.organizationId)) return null;
  }

  const existing = await getActiveAssetBySourceUrl(input.organizationId, 'upload', url, dbClient);
  if (existing) return existing;

  const stored = await headS3Object(readStorageConfig()!.bucketMedia, fileKey);
  const mimeType = stored?.contentType?.split(';')[0]?.trim().toLowerCase() ?? null;
  if (!stored?.size || !mimeType || !IMAGE_MIME_TYPES.has(mimeType)) return null;

  await reserveImageStorage(input.organizationId, fileKey, stored.size, dbClient);

  const asset = await createOrGetAssetByStorageKey(
    {
      organizationId: input.organizationId,
      kind: 'image',
      provider: 'upload',
      storageProvider: 's3',
      storageKey: fileKey,
      sourceUrl: url,
      title: titleFromFileKey(fileKey),
      mimeType,
      byteSize: stored.size,
      isExternal: false,
      status: 'active',
      createdByProfileId: input.profileId
    },
    dbClient,
    { updateOnConflict: false }
  );

  return asset.kind === 'image' ? asset : null;
}

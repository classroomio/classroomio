import type { TBlockCreate } from '@cio/utils/validation/block';

import { getStorageConfig } from '../../config/storage';
import { uploadToS3 } from '../../utils/s3';
import { generateFileKey } from '../../utils/upload';
import { createAssetFromUploadService } from '../assets/assets';
import { registerImageAsset } from '../block/image-assets';
import type { KbSourceContentPart } from './types';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);

/** `retry` marks a temporary failure, so the page is fetched again on the next run. */
export type KbSourceMediaResult = { block: TBlockCreate } | { skipped: string; retry?: boolean };

export type KbSourceMediaStore = (
  part: Extract<KbSourceContentPart, { kind: 'image' | 'file' }>,
  owner: { organizationId: string; profileId: string }
) => Promise<KbSourceMediaResult>;

/**
 * Copies an image or file out of the source into our storage and the media library, and returns the block that shows it.
 */
export const storeKbSourceMedia: KbSourceMediaStore = async (part, owner) => {
  const download = await part.download();
  if (!download) return { skipped: 'could not be downloaded', retry: true };
  if (download === 'too_large')
    return { skipped: `${part.kind} is larger than ${part.kind === 'image' ? '10' : '25'} MB` };

  const storage = getStorageConfig();
  const key = generateFileKey(download.fileName, owner.organizationId);

  if (part.kind === 'image') {
    if (!IMAGE_TYPES.has(download.contentType)) return { skipped: `${download.contentType} images are not supported` };
    if (download.bytes.length > MAX_IMAGE_BYTES) return { skipped: 'image is larger than 10 MB' };
    if (!storage.mediaPublicBaseUrl) return { skipped: 'media storage has no public URL' };

    const uploaded = await uploadToS3({
      Bucket: storage.bucketMedia,
      Key: key,
      Body: download.bytes,
      ContentType: download.contentType
    });
    if (!uploaded.success) return { skipped: 'image could not be stored', retry: true };

    const url = `${storage.mediaPublicBaseUrl.replace(/\/$/, '')}/${key}`;
    await registerImageAsset({ organizationId: owner.organizationId, profileId: owner.profileId, url });

    return { block: { type: 'image', data: { url, alt: part.alt || undefined, fit: 'natural' } } };
  }

  if (download.bytes.length > MAX_FILE_BYTES) return { skipped: 'file is larger than 25 MB' };

  const uploaded = await uploadToS3({
    Bucket: storage.bucketDocuments,
    Key: key,
    Body: download.bytes,
    ContentType: download.contentType
  });
  if (!uploaded.success) return { skipped: 'file could not be stored', retry: true };

  const asset = await createAssetFromUploadService(owner.organizationId, owner.profileId, {
    kind: 'document',
    provider: 'upload',
    storageProvider: 's3',
    storageKey: key,
    byteSize: download.bytes.length,
    mimeType: download.contentType,
    title: part.name,
    isExternal: false,
    metadata: { source: 'kb_source' }
  });

  return {
    block: {
      type: 'document',
      data: {
        type: download.contentType,
        name: part.name,
        link: '',
        key,
        size: download.bytes.length,
        assetId: asset.id
      }
    }
  };
};

import type { TAsset } from '@cio/db/types';
import { getFileUploadTypeKeyForMimeType } from '@cio/utils/file-upload';
import type { TDocumentBlockData } from '@cio/utils/validation/block';

const FALLBACK_DOCUMENT_TYPE = 'file';

/**
 * A document block's data for a library document. The link is left empty; reads sign it from the storage key.
 */
export function toDocumentBlockData(asset: TAsset, fallbackName: string): TDocumentBlockData {
  const documentType = asset.mimeType ? getFileUploadTypeKeyForMimeType(asset.mimeType) : null;

  return {
    type: documentType ?? FALLBACK_DOCUMENT_TYPE,
    name: asset.title ?? fallbackName,
    link: '',
    key: asset.storageKey ?? '',
    ...(asset.byteSize ? { size: asset.byteSize } : {}),
    assetId: asset.id
  };
}

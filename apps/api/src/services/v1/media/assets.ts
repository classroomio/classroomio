import type {
  TPublicApiAsset,
  TPublicApiAssetParam,
  TPublicApiAssetsQuery,
  TPublicApiAssetUploadResponse,
  TPublicApiCreateAsset,
  TPublicApiCreateDocumentUpload,
  TPublicApiUpdateAsset
} from '@cio/utils/validation/public-api';
import type { TAsset } from '@cio/db/types';

import { randomUUID } from 'node:crypto';

import { createAsset, createHlsAssetPlaceholder, deleteAsset } from '@cio/db/queries/assets';
import { getStorageConfig } from '@cio/core/config/storage';
import { generateTypedDocumentUploadPresignedUrl, generateVideoUploadPresignedUrl } from '@cio/core/utils/s3';
import { getFileUploadTypeKeyForMimeType } from '@cio/utils/file-upload';
import { MAX_DOCUMENT_SIZE, MAX_FILE_SIZE } from '@api/constants/upload';
import {
  deleteAssetService,
  getAssetService,
  listOrganizationAssetsService,
  updateAssetService
} from '@api/services/assets';
import { assertAutomationActor, assertOrgAdmin, assertOrgMember, toPublicApiPagination } from '@api/services/v1/shared';
import { AppError, ErrorCodes } from '@api/utils/errors';

const EXTENSION_BY_MIME_TYPE: Record<TPublicApiCreateAsset['mimeType'], string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/x-msvideo': 'avi',
  'video/x-matroska': 'mkv'
};

export function toPublicApiAsset(asset: TAsset): TPublicApiAsset {
  const metadata =
    asset.metadata && typeof asset.metadata === 'object' && !Array.isArray(asset.metadata)
      ? (asset.metadata as Record<string, unknown>)
      : {};

  return {
    id: asset.id,
    kind: asset.kind as TPublicApiAsset['kind'],
    provider: asset.provider as TPublicApiAsset['provider'],
    sourceUrl: asset.sourceUrl,
    mimeType: asset.mimeType,
    byteSize: asset.byteSize,
    title: asset.title,
    description: asset.description,
    thumbnailUrl: asset.thumbnailUrl,
    thumbnailCandidates: asset.thumbnailCandidates,
    durationSeconds: asset.durationSeconds,
    aspectRatio: asset.aspectRatio,
    isExternal: asset.isExternal,
    status: asset.status as TPublicApiAsset['status'],
    metadata,
    createdAt: asset.createdAt,
    updatedAt: asset.updatedAt
  };
}

export async function listPublicApiAssetsService(orgId: string, actorId: string | null, query: TPublicApiAssetsQuery) {
  await assertOrgMember(orgId, actorId);

  const result = await listOrganizationAssetsService(orgId, query);

  return {
    items: result.items.map(toPublicApiAsset),
    pagination: toPublicApiPagination(query.page, query.limit, result.total)
  };
}

export async function getPublicApiAssetService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiAssetParam
): Promise<TPublicApiAsset> {
  await assertOrgMember(orgId, actorId);

  const asset = await getAssetService(orgId, params.assetId);

  return toPublicApiAsset(asset);
}

export async function updatePublicApiAssetService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiAssetParam,
  payload: TPublicApiUpdateAsset
): Promise<TPublicApiAsset> {
  await assertOrgMember(orgId, actorId);

  const asset = await updateAssetService(orgId, params.assetId, payload);

  return toPublicApiAsset(asset);
}

export async function deletePublicApiAssetService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiAssetParam
): Promise<TPublicApiAsset> {
  await assertOrgAdmin(orgId, actorId);

  const asset = await deleteAssetService(orgId, params.assetId);
  if (!asset) {
    throw new AppError('Asset not found', ErrorCodes.ASSET_NOT_FOUND, 404);
  }

  return toPublicApiAsset(asset);
}

/**
 * Reserves an asset and returns a presigned URL to send its bytes to.
 *
 * The object key is derived from the asset id rather than issued separately, so
 * `assetId` is the only identifier the caller ever holds and ownership is a row
 * lookup instead of a parse. The row is created in `processing` and is promoted
 * when the upload is attached, which is also what lets the media pipeline and
 * the HLS encoder find it — a bare storage key could never be tracked that way.
 */
export async function createPublicApiAssetUploadService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiCreateAsset
): Promise<TPublicApiAssetUploadResponse> {
  assertAutomationActor(actorId);

  if (payload.byteSize > MAX_FILE_SIZE) {
    throw new AppError(
      `File size exceeds the maximum of ${Math.round(MAX_FILE_SIZE / 1024 / 1024)}MB`,
      ErrorCodes.VALIDATION_ERROR,
      413
    );
  }

  const asset = await createHlsAssetPlaceholder({
    organizationId: orgId,
    createdByProfileId: actorId,
    title: payload.fileName,
    byteSize: payload.byteSize,
    mimeType: payload.mimeType
  });

  const storageKey = `${asset.id}/source.${EXTENSION_BY_MIME_TYPE[payload.mimeType]}`;
  const uploadUrl = await presignOrDiscardPlaceholder(asset.id, orgId, storageKey, payload);
  const expiresAt = new Date(Date.now() + getStorageConfig().presignUploadExpiresSeconds * 1000).toISOString();

  return { assetId: asset.id, uploadUrl, expiresAt };
}

/**
 * Sign the upload, dropping the reserved row if signing fails. Without this the
 * caller keeps an asset it was never given a URL for, and nothing else cleans it
 * up: the abort endpoint is caller-triggered and the caller has no id yet.
 *
 * `byteSize` is signed into the URL, so the bytes uploaded must match the size
 * checked against the limit above.
 */
async function presignOrDiscardPlaceholder(
  assetId: string,
  orgId: string,
  storageKey: string,
  payload: TPublicApiCreateAsset
): Promise<string> {
  try {
    return await generateVideoUploadPresignedUrl(storageKey, payload.mimeType, payload.byteSize);
  } catch (error) {
    await deleteAsset(assetId, orgId).catch((cleanupError) => {
      console.error('Failed to discard asset placeholder after signing failure', { assetId, cleanupError });
    });

    throw error;
  }
}

/**
 * Reserves a document asset under a fresh storage key and signs an upload bound to the declared size and content
 * type. The asset stays `processing` until a document block uses it and the file is found in storage.
 * @throws AppError 413 when byteSize is over the organization document limit.
 */
export async function createPublicApiDocumentUploadService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiCreateDocumentUpload
): Promise<TPublicApiAssetUploadResponse> {
  assertAutomationActor(actorId);

  if (payload.byteSize > MAX_DOCUMENT_SIZE) {
    throw new AppError(
      `File size exceeds the maximum of ${Math.round(MAX_DOCUMENT_SIZE / 1024 / 1024)}MB`,
      ErrorCodes.VALIDATION_ERROR,
      413
    );
  }

  const extension = getFileUploadTypeKeyForMimeType(payload.mimeType) ?? 'bin';
  const storageKey = `${orgId}/documents/${randomUUID()}.${extension}`;
  const asset = await createAsset({
    organizationId: orgId,
    kind: 'document',
    provider: 'upload',
    storageProvider: 's3',
    storageKey,
    title: payload.fileName,
    byteSize: payload.byteSize,
    mimeType: payload.mimeType,
    isExternal: false,
    status: 'processing',
    createdByProfileId: actorId
  });

  let uploadUrl: string;
  try {
    uploadUrl = await generateTypedDocumentUploadPresignedUrl(storageKey, payload.mimeType, payload.byteSize);
  } catch (error) {
    await deleteAsset(asset.id, orgId).catch((cleanupError) => {
      console.error('Failed to discard document asset after signing failure', { assetId: asset.id, cleanupError });
    });

    throw error;
  }

  const expiresAt = new Date(Date.now() + getStorageConfig().presignUploadExpiresSeconds * 1000).toISOString();

  return { assetId: asset.id, uploadUrl, expiresAt };
}

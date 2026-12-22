import type {
  TPublicApiAsset,
  TPublicApiAssetParam,
  TPublicApiAssetUploadResponse,
  TPublicApiAssetsQuery,
  TPublicApiCompleteAssetUploadResponse,
  TPublicApiCreateAsset,
  TPublicApiCreateDocumentUpload,
  TPublicApiUpdateAsset
} from '@cio/utils/validation/public-api';
import type { TAsset } from '@cio/db/types';

import { randomUUID } from 'node:crypto';

import { createAsset, createHlsAssetPlaceholder, deleteAsset, getAssetById } from '@cio/db/queries/assets';
import {
  deleteAssetService,
  getAssetService,
  listOrganizationAssetsService,
  updateAssetService
} from '@cio/core/services/assets/assets';
import { getStorageConfig } from '@cio/core/config/storage';
import { assertStorageCapacityOrThrow } from '@cio/core/services/assets/storage-limit';
import { generateTypedDocumentUploadPresignedUrl, generateVideoUploadPresignedUrl } from '@cio/core/utils/s3';
import { getFileUploadTypeKeyForMimeType } from '@cio/utils/file-upload';
import { MAX_DOCUMENT_SIZE, MAX_FILE_SIZE } from '@api/constants/upload';
import {
  assertAutomationActor,
  assertOrgAdmin,
  assertOrgTeamMember,
  toPublicApiPagination
} from '@api/services/v1/shared';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { completeVideoUpload, describeUnacceptedVideoStages } from '@cio/core/services/assets/video-upload';

const EXTENSION_BY_MIME_TYPE: Record<TPublicApiCreateAsset['mimeType'], string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/x-msvideo': 'avi',
  'video/x-matroska': 'mkv'
};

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

  await assertStorageCapacityOrThrow(orgId, payload.byteSize);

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
 * @throws AppError 413 when byteSize is over the organization document limit, 403 when the plan's storage is full.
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

  await assertStorageCapacityOrThrow(orgId, payload.byteSize);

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

export function toPublicAsset(asset: TAsset): TPublicApiAsset {
  const exposesUrl = asset.kind === 'image' || asset.isExternal;

  return {
    id: asset.id,
    kind: asset.kind as TPublicApiAsset['kind'],
    provider: asset.provider,
    title: asset.title,
    description: asset.description,
    status: asset.status as TPublicApiAsset['status'],
    mimeType: asset.mimeType,
    byteSize: asset.byteSize,
    url: exposesUrl ? asset.sourceUrl : null,
    thumbnailUrl: asset.thumbnailUrl,
    durationSeconds: asset.durationSeconds,
    isExternal: asset.isExternal,
    createdAt: String(asset.createdAt),
    updatedAt: asset.updatedAt ? String(asset.updatedAt) : null
  };
}

export async function listPublicApiAssetsService(orgId: string, actorId: string | null, query: TPublicApiAssetsQuery) {
  await assertOrgTeamMember(orgId, actorId);

  const result = await listOrganizationAssetsService(orgId, { ...query, includeExternal: true });

  return {
    items: result.items.map(toPublicAsset),
    pagination: toPublicApiPagination(query.page, query.limit, result.total)
  };
}

export async function getPublicApiAssetService(orgId: string, actorId: string | null, params: TPublicApiAssetParam) {
  await assertOrgTeamMember(orgId, actorId);

  return toPublicAsset(await getAssetService(orgId, params.assetId));
}

export async function updatePublicApiAssetService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiAssetParam,
  payload: TPublicApiUpdateAsset
) {
  await assertOrgTeamMember(orgId, actorId);

  return toPublicAsset(await updateAssetService(orgId, params.assetId, payload));
}

export async function deletePublicApiAssetService(orgId: string, actorId: string | null, params: TPublicApiAssetParam) {
  await assertOrgAdmin(orgId, actorId);

  return toPublicAsset(await deleteAssetService(orgId, params.assetId));
}

/**
 * Completes a reserved video upload and starts its processing, so the video is ready in the media library
 * whether or not a lesson uses it. Media processing starts in the background; HLS encoding waits its turn if
 * the organization is already encoding another video. Safe to repeat: if a processing stage could not be
 * queued, the upload stays recorded and a later call queues the missing stage.
 * @throws AppError 404, 400, 409 or 413 as `completeVideoUpload` does, and 503
 * `MEDIA_PROCESSING_NOT_QUEUED` when media processing or encoding could not be queued.
 */
export async function completePublicApiVideoUploadService(
  orgId: string,
  actorId: string | null,
  assetId: string
): Promise<TPublicApiCompleteAssetUploadResponse> {
  assertAutomationActor(actorId);
  const completion = await completeVideoUpload(orgId, actorId, assetId, 'queued');

  if (completion.unacceptedStages.length > 0) {
    const stages = describeUnacceptedVideoStages(completion.unacceptedStages);

    throw new AppError(
      `The video was uploaded, but its ${stages} could not be queued. Call complete again with this assetId to retry.`,
      ErrorCodes.MEDIA_PROCESSING_NOT_QUEUED,
      503
    );
  }

  const asset = await getAssetById(assetId, orgId);
  if (!asset) {
    throw new AppError('Asset not found', ErrorCodes.NOT_FOUND, 404);
  }

  return { assetId, status: asset.status, hlsStatus: asset.hlsStatus };
}

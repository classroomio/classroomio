import { AppError, ErrorCodes } from '@cio/utils/errors';
import { assetReferencedByGlobalTemplate } from '@cio/db/queries/course';
import { env } from '../../config/env';
import { type DbOrTxClient, db } from '@cio/db/drizzle';
import { lockAccountRoot } from '@cio/db/queries/limits';
import { assertVideoUploadPlan } from '../organization/plan-features';
import { assertStorageCapacityOrThrow } from './storage-limit';
import { startMediaJob } from '../jobs/media-jobs';
import type {
  TAssetAttach,
  TAssetCreateAndAttach,
  TAssetCreateUpload,
  TAssetDetach,
  TAssetExportQuery,
  TAssetListQuery,
  TAssetStorageQuery,
  TAssetUpdate,
  TBatchPresignHls,
  TBatchPresignHls1080,
  TFinalizeHls1080,
  TFinalizeHlsAsset,
  TInitHlsAsset,
  THls1080Status,
  TYouTubeMetadataQuery,
  TVimeoMetadataQuery
} from '@cio/utils/validation/assets';
import { ACTIVITY_PACKAGE_SLOT } from '@cio/utils/validation/assets';
import type { TTranscriptResponse, TUpdateTranscript } from '@cio/utils/validation/media';
import {
  assetUsageExistsForTarget,
  AssetUsageAlreadyExistsError,
  createAssetAndUsage,
  createAssetUsage,
  createHlsAssetPlaceholder,
  createOrGetAssetByStorageKey,
  getMeteredBytesByStorageKey,
  deleteAsset,
  deleteAssetUsage,
  lockAssetForDelete,
  finalizeHlsAsset as finalizeHlsAssetQuery,
  finalizeHls1080Rendition,
  assetLocationsReferencedElsewhere,
  getAssetById,
  getAssetOrganizationIdsByAssetIds,
  getAssetOrganizationIdsByStorageKeys,
  getAssetStorageSummaryByOrg,
  listAssetsByOrg,
  listAssetsForExport,
  listAssetUsagesByAsset,
  updateAsset
} from '@cio/db/queries/assets';
import {
  getActivityNavInfoByIds,
  getLessonNavInfoByIds,
  getMediaTranscriptByAsset,
  recordDeadLetterJob,
  updateMediaTranscriptContent
} from '@cio/db/queries';

import {
  abortUnfinishedVideoUploads,
  cleanupAbortSignal,
  deleteFromS3,
  generateTranscriptVttPresignedUrl,
  generateUploadPresignedUrl,
  headDocumentObject,
  headVideoObject,
  TRANSCRIPT_VTT_PRESIGN_SECONDS
} from '../../utils/s3';
import { extractVimeoDetails, toCanonicalVimeoUrl, getYoutubeVideoId } from '@cio/utils';
import { readOrganizationIdFromFileKey, resolveFileKeyOwnerOrganizationIds } from '../../utils/upload';
import { getAssetRawFileBucket, getS3Client, getStorageConfig } from '../../config/storage';
import {
  enqueueAdmitMediaJob,
  enqueueAssetStorageCleanup,
  isRedisConfigured,
  JOB_NAMES,
  QUEUE_NAMES,
  type TAssetStorageCleanupPayload,
  withQueueDeadline
} from '@cio/jobs';
import type { TAsset } from '@cio/db/types';

type YouTubeOEmbedResponse = {
  title?: unknown;
  thumbnail_url?: unknown;
};

type YouTubeWatchPageMetadata = {
  title: string | null;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
};

const VIMEO_OEMBED_TIMEOUT_MS = 4000;
const YOUTUBE_METADATA_TIMEOUT_MS = 4000;

function assertAssetExists<T>(asset: T | null): T {
  if (!asset) {
    throw new AppError('Asset not found', ErrorCodes.ASSET_NOT_FOUND, 404);
  }

  return asset;
}

function decodeHtmlEntities(value: string): string {
  return value
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&#x27;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>');
}

function extractMetaContent(html: string, pattern: RegExp): string | null {
  const match = html.match(pattern);
  const value = match?.[1];
  if (!value) {
    return null;
  }

  const decoded = decodeHtmlEntities(value.trim());
  return decoded.length ? decoded : null;
}

function extractDurationSeconds(html: string): number | null {
  const lengthSecondsMatch = html.match(/"lengthSeconds":"(\d+)"/);
  if (lengthSecondsMatch?.[1]) {
    const parsed = Number.parseInt(lengthSecondsMatch[1], 10);
    return Number.isFinite(parsed) ? parsed : null;
  }

  const approxDurationMsMatch = html.match(/"approxDurationMs":"(\d+)"/);
  if (approxDurationMsMatch?.[1]) {
    const parsed = Number.parseInt(approxDurationMsMatch[1], 10);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Math.round(parsed / 1000);
    }
  }

  return null;
}

/**
 * Free YouTube oEmbed lookup — no API key, no provider credits. Used for video
 * titles and thumbnails, including bulk playlist expansion where paying the
 * provider per video would be prohibitive.
 */
export async function fetchYouTubeOEmbed(
  videoUrl: string
): Promise<{ title: string | null; thumbnailUrl: string | null }> {
  try {
    const response = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(videoUrl)}`, {
      signal: AbortSignal.timeout(YOUTUBE_METADATA_TIMEOUT_MS)
    });
    if (!response.ok) {
      return {
        title: null,
        thumbnailUrl: null
      };
    }

    const data = (await response.json()) as YouTubeOEmbedResponse;
    const title = typeof data.title === 'string' && data.title.trim().length ? data.title.trim() : null;
    const thumbnailUrl =
      typeof data.thumbnail_url === 'string' && data.thumbnail_url.trim().length ? data.thumbnail_url.trim() : null;

    return {
      title,
      thumbnailUrl
    };
  } catch {
    return {
      title: null,
      thumbnailUrl: null
    };
  }
}

async function fetchYouTubeWatchPageMetadata(videoId: string): Promise<YouTubeWatchPageMetadata> {
  try {
    const response = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      signal: AbortSignal.timeout(YOUTUBE_METADATA_TIMEOUT_MS)
    });
    if (!response.ok) {
      return {
        title: null,
        durationSeconds: null,
        thumbnailUrl: null
      };
    }

    const html = await response.text();
    const title =
      extractMetaContent(html, /<meta\s+property="og:title"\s+content="([^"]+)"/i) ??
      extractMetaContent(html, /<meta\s+name="title"\s+content="([^"]+)"/i);
    const thumbnailUrl = extractMetaContent(html, /<meta\s+property="og:image"\s+content="([^"]+)"/i);
    const durationSeconds = extractDurationSeconds(html);

    return {
      title,
      durationSeconds,
      thumbnailUrl
    };
  } catch {
    return {
      title: null,
      durationSeconds: null,
      thumbnailUrl: null
    };
  }
}

type VimeoOEmbedResponse = {
  title?: unknown;
  duration?: unknown;
  thumbnail_url?: unknown;
  author_name?: unknown;
};

async function fetchVimeoOEmbed(videoUrl: string): Promise<{
  title: string | null;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  authorName: string | null;
}> {
  try {
    const response = await fetch(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(videoUrl)}`, {
      signal: AbortSignal.timeout(VIMEO_OEMBED_TIMEOUT_MS)
    });
    if (!response.ok) {
      return {
        title: null,
        durationSeconds: null,
        thumbnailUrl: null,
        authorName: null
      };
    }

    const data = (await response.json()) as VimeoOEmbedResponse;
    const title = typeof data.title === 'string' && data.title.trim().length ? data.title.trim() : null;
    const durationSeconds =
      typeof data.duration === 'number' && Number.isFinite(data.duration) && data.duration >= 0
        ? Math.round(data.duration)
        : null;
    const thumbnailUrl =
      typeof data.thumbnail_url === 'string' && data.thumbnail_url.trim().length ? data.thumbnail_url.trim() : null;
    const authorName =
      typeof data.author_name === 'string' && data.author_name.trim().length ? data.author_name.trim() : null;

    return {
      title,
      durationSeconds,
      thumbnailUrl,
      authorName
    };
  } catch {
    return {
      title: null,
      durationSeconds: null,
      thumbnailUrl: null,
      authorName: null
    };
  }
}

const VIMEO_BACKFILL_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes

function isGenericVimeoTitle(title: string | null | undefined, sourceUrl: string | null | undefined): boolean {
  if (!title) {
    return true;
  }

  const trimmedTitle = title.trim().toLowerCase();
  if (!trimmedTitle || trimmedTitle === 'vimeo' || trimmedTitle === 'vimeo video') {
    return true;
  }

  if (sourceUrl && trimmedTitle === sourceUrl.trim().toLowerCase()) {
    return true;
  }

  return false;
}

export function shouldBackfillVimeoAsset(asset: TAsset): boolean {
  const isVimeoProvider = asset.provider === 'vimeo';
  const isVimeoSource = Boolean(asset.sourceUrl && extractVimeoDetails(asset.sourceUrl));
  if (!isVimeoProvider && !isVimeoSource) {
    return false;
  }

  const hasMissingThumbnail = !asset.thumbnailUrl;
  const hasMissingDuration = asset.durationSeconds == null;
  const hasGenericTitle = isGenericVimeoTitle(asset.title, asset.sourceUrl);

  if (!hasMissingThumbnail && !hasMissingDuration && !hasGenericTitle) {
    return false;
  }

  const assetMetadata =
    typeof asset.metadata === 'object' && asset.metadata !== null && !Array.isArray(asset.metadata)
      ? (asset.metadata as Record<string, unknown>)
      : {};

  const lastAttemptTimestamp = typeof assetMetadata.lastVimeoFetchAt === 'number' ? assetMetadata.lastVimeoFetchAt : 0;
  const now = Date.now();

  if (now - lastAttemptTimestamp < VIMEO_BACKFILL_COOLDOWN_MS) {
    return false;
  }

  return true;
}

const MAX_CONCURRENT_VIMEO_BACKFILLS = 3;
const inFlightVimeoBackfills = new Set<string>();
const queuedVimeoBackfillIds = new Set<string>();
const vimeoBackfillQueue: TAsset[] = [];
let activeVimeoBackfillCount = 0;

function processVimeoBackfillQueue(): void {
  while (activeVimeoBackfillCount < MAX_CONCURRENT_VIMEO_BACKFILLS && vimeoBackfillQueue.length > 0) {
    const nextAsset = vimeoBackfillQueue.shift();
    if (!nextAsset) break;

    queuedVimeoBackfillIds.delete(nextAsset.id);
    activeVimeoBackfillCount++;

    backfillVimeoAsset(nextAsset)
      .catch((err) => {
        console.warn(`[Assets] Queued Vimeo backfill failed for ${nextAsset.id}:`, err);
      })
      .finally(() => {
        activeVimeoBackfillCount = Math.max(0, activeVimeoBackfillCount - 1);
        processVimeoBackfillQueue();
      });
  }
}

/**
 * Enqueues a Vimeo asset for background metadata backfill with concurrency control
 * and asset-ID deduplication across active and queued jobs. Non-blocking.
 */
export function queueVimeoBackfill(asset: TAsset): void {
  if (!shouldBackfillVimeoAsset(asset)) {
    return;
  }

  if (inFlightVimeoBackfills.has(asset.id) || queuedVimeoBackfillIds.has(asset.id)) {
    return;
  }

  queuedVimeoBackfillIds.add(asset.id);
  vimeoBackfillQueue.push(asset);
  processVimeoBackfillQueue();
}

export async function backfillVimeoAsset(asset: TAsset): Promise<TAsset> {
  const rawUrl = asset.sourceUrl;
  if (!rawUrl) {
    return asset;
  }

  if (inFlightVimeoBackfills.has(asset.id)) {
    return asset;
  }

  inFlightVimeoBackfills.add(asset.id);

  const vimeoDetails = extractVimeoDetails(rawUrl);
  const sourceUrl = vimeoDetails ? toCanonicalVimeoUrl(vimeoDetails) : rawUrl;
  if (!sourceUrl) {
    inFlightVimeoBackfills.delete(asset.id);
    return asset;
  }

  const assetMetadata =
    typeof asset.metadata === 'object' && asset.metadata !== null && !Array.isArray(asset.metadata)
      ? (asset.metadata as Record<string, unknown>)
      : {};

  const now = Date.now();
  const updatedMetadata: Record<string, unknown> = {
    ...assetMetadata,
    lastVimeoFetchAt: now
  };

  try {
    const oembed = await fetchVimeoOEmbed(sourceUrl);
    const patch: Partial<TAsset> = {};

    if (oembed.thumbnailUrl && !asset.thumbnailUrl) {
      patch.thumbnailUrl = oembed.thumbnailUrl;
      updatedMetadata.thumbnailUrl = oembed.thumbnailUrl;
    }

    if (oembed.durationSeconds != null && asset.durationSeconds == null) {
      patch.durationSeconds = oembed.durationSeconds;
      updatedMetadata.duration = oembed.durationSeconds;
    }

    if (oembed.title && isGenericVimeoTitle(asset.title, asset.sourceUrl)) {
      patch.title = oembed.title;
      updatedMetadata.title = oembed.title;
    }

    if (oembed.authorName && !assetMetadata.authorName) {
      updatedMetadata.authorName = oembed.authorName;
    }

    if (vimeoDetails?.videoId && !assetMetadata.videoId) {
      updatedMetadata.videoId = vimeoDetails.videoId;
    }

    if (vimeoDetails?.hash && !assetMetadata.hash) {
      updatedMetadata.hash = vimeoDetails.hash;
    }

    patch.metadata = updatedMetadata;

    const updated = await updateAsset(asset.id, asset.organizationId, patch);
    return updated ?? { ...asset, ...patch };
  } catch (error) {
    console.error(`Failed to backfill Vimeo asset ${asset.id}:`, error);
    return {
      ...asset,
      metadata: updatedMetadata
    };
  } finally {
    inFlightVimeoBackfills.delete(asset.id);
  }
}

export async function listOrganizationAssetsService(orgId: string, query: TAssetListQuery) {
  try {
    const result = await listAssetsByOrg(orgId, query);
    for (const asset of result.items) {
      queueVimeoBackfill(asset);
    }

    return result;
  } catch (error) {
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to list assets',
      ErrorCodes.ASSET_LIST_FAILED,
      500
    );
  }
}

/**
 * A caller-supplied `storageKey` for an upload asset must not resolve to an
 * object another organization owns — otherwise an org member could register
 * an asset over another tenant's known object key and have it processed
 * (media pipeline, HLS encode) under their own asset. Mirrors the ownership
 * check `findUnauthorizedDownloadKeys` already applies to download presigns:
 * a `<uuid>/` prefix is either an organization id or the id of an asset the
 * public API created, and a bare key an existing asset already claims is
 * scoped to that asset's organization too.
 */
async function assertStorageKeyOwnedByOrg(orgId: string, storageKey: string): Promise<void> {
  const prefix = readOrganizationIdFromFileKey(storageKey);
  const [prefixAssetOwners, claimingOwners] = await Promise.all([
    prefix ? getAssetOrganizationIdsByAssetIds([prefix]) : Promise.resolve(new Map<string, string>()),
    prefix ? Promise.resolve(new Map<string, string[]>()) : getAssetOrganizationIdsByStorageKeys([storageKey])
  ]);

  const ownerOrgIds = resolveFileKeyOwnerOrganizationIds(storageKey, {
    prefixAssetOrganizationId: prefix ? prefixAssetOwners.get(prefix) : undefined,
    claimingOrganizationIds: claimingOwners.get(storageKey)
  });

  if (ownerOrgIds.length > 0 && !ownerOrgIds.includes(orgId)) {
    throw new AppError('Storage key does not belong to this organization', ErrorCodes.FORBIDDEN, 403);
  }
}

function buildAssetValues(orgId: string, profileId: string, data: TAssetCreateUpload) {
  return {
    organizationId: orgId,
    kind: data.kind,
    provider: data.provider,
    storageProvider: data.storageProvider,
    storageKey: data.storageKey ?? null,
    sourceUrl: data.sourceUrl ?? null,
    mimeType: data.mimeType ?? null,
    byteSize: data.byteSize ?? null,
    checksum: data.checksum ?? null,
    title: data.title ?? null,
    description: data.description ?? null,
    thumbnailUrl: data.thumbnailUrl ?? null,
    durationSeconds: data.durationSeconds ?? null,
    aspectRatio: data.aspectRatio ?? null,
    isExternal: data.provider === 'upload' ? false : data.isExternal,
    status: 'active' as const,
    metadata: data.metadata ?? {},
    createdByProfileId: profileId
  };
}

function getStoredUploadBytes(data: TAssetCreateUpload): number {
  if (data.provider !== 'upload') return 0;

  return data.byteSize ?? 0;
}

/**
 * For an uploaded video or document with a storage key, replaces the client-reported size with the size of the object
 * in storage, so a missing or understated `byteSize` cannot dodge the storage limit.
 */
async function assertVideoUploadAllowed(orgId: string, data: Pick<TAssetCreateUpload, 'provider' | 'kind'>) {
  if (data.provider !== 'upload' || data.kind !== 'video') return;

  await assertVideoUploadPlan(orgId);
}

async function withMeasuredUploadBytes(data: TAssetCreateUpload): Promise<TAssetCreateUpload> {
  if (data.provider !== 'upload' || !data.storageKey) return data;
  if (data.kind !== 'video' && data.kind !== 'document') return data;

  const head =
    data.kind === 'video' ? await headVideoObject(data.storageKey) : await headDocumentObject(data.storageKey);
  if (!head.exists) return data;

  return { ...data, byteSize: head.byteSize };
}

async function reserveUploadCapacity(orgId: string, data: TAssetCreateUpload, dbClient: DbOrTxClient): Promise<void> {
  const uploadBytes = getStoredUploadBytes(data);
  if (uploadBytes <= 0) return;

  await lockAccountRoot(orgId, dbClient);

  const storedBytes = data.storageKey
    ? await getMeteredBytesByStorageKey(orgId, data.provider, data.storageKey, dbClient)
    : 0;

  await assertStorageCapacityOrThrow(orgId, Math.max(0, uploadBytes - storedBytes), dbClient);
}

function scheduleAssetBackgroundWork(orgId: string, profileId: string, asset: TAsset): void {
  // Fire-and-forget: enqueue lesson-video post-processing for new uploads.
  // Errors are logged but never block the asset response.
  if (asset.kind === 'video' && asset.provider === 'upload' && asset.storageKey) {
    void enqueueMediaPostProcessingForAsset({
      organizationId: orgId,
      assetId: asset.id,
      storageKey: asset.storageKey,
      triggeredByProfileId: profileId
    });
  }

  // Vimeo oEmbed is slow and third-party controlled. Reads and writes return
  // the persisted asset immediately while the bounded queue repairs metadata.
  queueVimeoBackfill(asset);
}

export async function createAssetFromUploadService(orgId: string, profileId: string, input: TAssetCreateUpload) {
  try {
    await assertVideoUploadAllowed(orgId, input);
    const data = await withMeasuredUploadBytes(input);

    if (data.provider === 'upload' && data.storageKey) {
      await assertStorageKeyOwnedByOrg(orgId, data.storageKey);
    }

    const asset = await db.transaction(async (tx) => {
      await reserveUploadCapacity(orgId, data, tx);

      return createOrGetAssetByStorageKey(buildAssetValues(orgId, profileId, data), tx);
    });
    scheduleAssetBackgroundWork(orgId, profileId, asset);

    return asset;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to create asset',
      ErrorCodes.ASSET_CREATE_FAILED,
      500
    );
  }
}

export async function createAndAttachAssetService(orgId: string, profileId: string, input: TAssetCreateAndAttach) {
  if (input.attach.slotType === ACTIVITY_PACKAGE_SLOT) {
    throw new AppError('Attach a package through the activity service', ErrorCodes.VALIDATION_ERROR, 400);
  }

  try {
    if (input.asset.provider === 'upload' && input.asset.storageKey) {
      await assertStorageKeyOwnedByOrg(orgId, input.asset.storageKey);
    }

    await assertVideoUploadAllowed(orgId, input.asset);
    const measuredAsset = await withMeasuredUploadBytes(input.asset);
    const assetValues = buildAssetValues(orgId, profileId, measuredAsset);
    const usageValues = {
      organizationId: orgId,
      targetType: input.attach.targetType,
      targetId: input.attach.targetId,
      slotType: input.attach.slotType,
      slotKey: input.attach.slotKey ?? null,
      position: input.attach.position ?? null,
      createdByProfileId: profileId
    };
    const result = await db.transaction(async (tx) => {
      await reserveUploadCapacity(orgId, measuredAsset, tx);

      return createAssetAndUsage(assetValues, usageValues, tx);
    });
    scheduleAssetBackgroundWork(orgId, profileId, result.asset);

    return result;
  } catch (error) {
    if (error instanceof AssetUsageAlreadyExistsError) {
      throw new AppError('Asset is already attached to this target', ErrorCodes.ASSET_ALREADY_ATTACHED, 409);
    }

    if (error instanceof AppError) {
      throw error;
    }

    const errorMessage = error instanceof Error ? error.message : 'Failed to attach asset';
    throw new AppError(errorMessage, ErrorCodes.ASSET_ATTACH_FAILED, 500);
  }
}

/**
 * Queues an uploaded video's media job through the admission job, which retries it and waits while another job owns
 * the asset. Returns false, and records a dead letter, when the admission itself could not be queued.
 */
export async function enqueueMediaPostProcessingForAsset(input: {
  organizationId: string;
  assetId: string;
  storageKey: string;
  triggeredByProfileId: string | null;
}): Promise<boolean> {
  try {
    if (!isRedisConfigured()) {
      // No queue to retry admission through without Redis — fall back to the
      // direct call, same as before. startMediaJob still creates the
      // media_job row and just skips the BullMQ enqueue in that case.
      await startMediaJob(input);
      return true;
    }

    await enqueueAdmitMediaJob(input);
    return true;
  } catch (error) {
    console.error('enqueueMediaPostProcessingForAsset failed:', error);

    await recordDeadLetterJob({
      organizationId: input.organizationId,
      domain: 'media',
      runId: null,
      queueName: 'org-media-job-cap',
      jobName: 'enqueue-media-post-processing',
      bullmqJobId: null,
      payload: input as unknown as Record<string, unknown>,
      error: {
        code: error instanceof AppError ? error.code : ErrorCodes.INTERNAL_ERROR,
        message: error instanceof Error ? error.message : 'Failed to enqueue media post-processing'
      }
    }).catch((dlqError) => {
      console.error('enqueueMediaPostProcessingForAsset dead-letter write failed:', dlqError);
    });

    return false;
  }
}

export async function getAssetService(orgId: string, assetId: string) {
  try {
    const asset = await getAssetById(assetId, orgId);
    const existingAsset = assertAssetExists(asset);

    queueVimeoBackfill(existingAsset);

    return existingAsset;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch asset',
      ErrorCodes.ASSET_FETCH_FAILED,
      500
    );
  }
}

/**
 * Restoring an archived upload puts its bytes back on the account's storage, so it must fit the storage limit.
 */
async function reserveRestoreCapacity(orgId: string, assetId: string, dbClient: DbOrTxClient): Promise<void> {
  await lockAccountRoot(orgId, dbClient);

  const asset = await getAssetById(assetId, orgId, dbClient);
  if (!asset || asset.status !== 'archived' || asset.isExternal) return;

  const source = (asset.metadata as { source?: string } | null)?.source;
  if (source === 'exercise_video_recording') return;

  await assertStorageCapacityOrThrow(orgId, Number(asset.byteSize ?? 0), dbClient);
}

export async function updateAssetService(orgId: string, assetId: string, data: TAssetUpdate) {
  try {
    const updated = await db.transaction(async (tx) => {
      if (data.status === 'active') await reserveRestoreCapacity(orgId, assetId, tx);

      return updateAsset(assetId, orgId, data, tx);
    });
    return assertAssetExists(updated);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to update asset',
      ErrorCodes.ASSET_UPDATE_FAILED,
      500
    );
  }
}

/**
 * Set the chosen thumbnail URL for an asset. Accepts URLs that are either
 * (a) one of the asset's auto-generated candidates, or (b) a freshly uploaded
 * URL on the org's media bucket. Anything else is rejected so callers can't
 * point the asset at an arbitrary remote image.
 */
export async function selectAssetThumbnailService(orgId: string, assetId: string, thumbnailUrl: string) {
  try {
    const asset = await getAssetById(assetId, orgId);
    assertAssetExists(asset);

    const candidates = (asset?.thumbnailCandidates ?? []) as string[];
    const mediaBase = getStorageConfig().mediaPublicBaseUrl?.replace(/\/$/, '') ?? null;
    const isCandidate = candidates.includes(thumbnailUrl);
    const isOnMediaBucket = Boolean(mediaBase && thumbnailUrl.startsWith(`${mediaBase}/`));

    if (!isCandidate && !isOnMediaBucket) {
      throw new AppError(
        'Thumbnail URL must be a generated candidate or a media-bucket upload',
        ErrorCodes.VALIDATION_ERROR,
        400
      );
    }

    const updated = await updateAsset(assetId, orgId, { thumbnailUrl });
    return assertAssetExists(updated);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to update asset thumbnail',
      ErrorCodes.ASSET_UPDATE_FAILED,
      500
    );
  }
}

/**
 * Collect every object-storage location backing an asset so a background job
 * can purge them after the DB row (and its cascaded rows) is deleted. Derived
 * media live under predictable per-asset prefixes; the raw upload is the only
 * standalone key (and HLS uploads leave `storageKey` null).
 */
async function buildAssetStorageCleanupPayload(asset: TAsset): Promise<TAssetStorageCleanupPayload> {
  const config = getStorageConfig();

  const prefixes: TAssetStorageCleanupPayload['prefixes'] =
    asset.kind === 'scorm'
      ? [{ bucket: config.bucketScorm, prefix: `scorm/${asset.id}/` }]
      : [
          { bucket: config.bucketVideos, prefix: `${asset.id}/` },
          { bucket: config.bucketMedia, prefix: `thumbnails/${asset.id}/` },
          { bucket: config.bucketMedia, prefix: `audio/${asset.id}/` },
          { bucket: config.bucketMedia, prefix: `transcripts/${asset.id}/` }
        ];

  const keys: TAssetStorageCleanupPayload['keys'] = [];
  if (asset.kind !== 'scorm' && asset.kind !== 'image' && asset.provider === 'upload' && asset.storageKey) {
    keys.push({ bucket: getAssetRawFileBucket(asset.kind), key: asset.storageKey });
  }

  const shared = await assetLocationsReferencedElsewhere(
    asset.id,
    keys.map((entry) => entry.key),
    prefixes.map((entry) => entry.prefix)
  );
  const keptKeys = keys.filter((entry) => !shared.keys.has(entry.key));
  const keptPrefixes = prefixes.filter((entry) => !shared.prefixes.has(entry.prefix));

  return { assetId: asset.id, organizationId: asset.organizationId, prefixes: keptPrefixes, keys: keptKeys };
}

/**
 * Queues the removal of files no asset needs any more. When the job can't be queued, or the queue does not answer
 * within 5 seconds, the payload is kept as a dead letter instead, because nothing else records where the files are.
 * A late answer can leave both a job and a dead letter, which is harmless: deleting is idempotent. Never throws, so a
 * cleanup problem never fails the delete or import that asked for it.
 */
export async function queueAssetStorageCleanup(payload: TAssetStorageCleanupPayload): Promise<void> {
  try {
    const enqueued = enqueueAssetStorageCleanup(payload);
    await withQueueDeadline(enqueued, 'asset-storage-cleanup enqueue');
  } catch (error) {
    console.error('queueAssetStorageCleanup error:', { payload, error });

    const deadLetter = {
      organizationId: payload.organizationId,
      domain: 'media',
      runId: null,
      queueName: QUEUE_NAMES.storageCleanup,
      jobName: JOB_NAMES.storageCleanup.assetStorageCleanup,
      bullmqJobId: null,
      payload: payload as unknown as Record<string, unknown>,
      error: {
        code: ErrorCodes.INTERNAL_ERROR,
        message: error instanceof Error ? error.message : 'Failed to queue storage cleanup'
      }
    };

    await recordDeadLetterJob(deadLetter).catch((deadLetterError) => {
      console.error('queueAssetStorageCleanup dead-letter write failed:', { payload, deadLetterError });
    });
  }
}

/**
 * Purge object-storage files no asset needs any more, and abort the unfinished video uploads the payload names.
 * Idempotent — missing objects are fine. Each storage request gives up after 15 seconds, so a storage service that
 * stops answering cannot hold the job or request running the purge. A prefix delete does not report objects storage
 * refused inside a batch.
 * @throws when a request fails or does not answer, or a single file's delete is refused, so the cleanup job retries.
 */
export async function purgeAssetStorage(payload: TAssetStorageCleanupPayload): Promise<void> {
  for (const { bucket, prefix } of payload.prefixes) {
    await deleteHlsAssetObjects(bucket, prefix);
  }

  for (const { bucket, key } of payload.keys) {
    const result = await deleteFromS3({ Bucket: bucket, Key: key }, cleanupAbortSignal());
    if (!result.success) {
      throw new Error(`Failed to delete ${bucket}/${key}: ${result.error ?? 'unknown error'}`);
    }
  }

  for (const uploadPrefix of payload.unfinishedVideoUploadPrefixes ?? []) {
    await abortUnfinishedVideoUploads(uploadPrefix);
  }
}

const MAX_NAMED_USAGES = 3;

const USAGE_TARGET_NAMES: Record<string, string> = {
  lesson: 'lesson',
  activity: 'package',
  exercise: 'exercise',
  question: 'question'
};

function ownNav<T extends { organizationId: string | null }>(nav: T | undefined, orgId: string): T | undefined {
  return nav?.organizationId === orgId ? nav : undefined;
}

function describeUsage(usage: LiveAssetUsage): string {
  const target = USAGE_TARGET_NAMES[usage.targetType] ?? 'place';
  if (!usage.targetTitle) return `another ${target}`;

  return `the ${target} “${usage.targetTitle}” of the course “${usage.courseTitle}”`;
}

/** Says in plain words where an asset is still used, for the person who tried to delete it. */
function assetInUseMessage(asset: TAsset, usages: LiveAssetUsage[]): string {
  const usageByTarget = new Map(usages.map((usage) => [`${usage.targetType}:${usage.targetId}`, usage]));
  const places = [...usageByTarget.values()].map(describeUsage);
  const named = places.slice(0, MAX_NAMED_USAGES);
  const unnamedCount = places.length - named.length;
  const parts = unnamedCount > 0 ? [...named, `${unnamedCount} more`] : named;
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];

  return `This ${asset.kind === 'video' ? 'video' : 'file'} is still used in ${list}. Remove it there first, then delete it.`;
}

type LiveAssetUsage = Awaited<ReturnType<typeof resolveLiveAssetUsages>>[number];

/**
 * Resolve an asset's usages to only the *live* ones. `asset_usages.target_id`
 * has no FK to its target table, so a hard-deleted lesson can leave an orphaned
 * usage row behind. Those rows are not real attachments — they must not block
 * deletion or appear in the usage list — so lesson usages whose lesson no longer
 * exists are dropped. Surviving lesson usages are enriched with course context
 * for the "go to lesson" link; non-lesson targets carry null enrichment fields.
 * A target in a course of another organization still counts, but comes without its course and titles.
 */
async function resolveLiveAssetUsages(orgId: string, assetId: string) {
  const usages = await listAssetUsagesByAsset(assetId, orgId);
  const lessonIds = usages.filter((usage) => usage.targetType === 'lesson').map((usage) => usage.targetId);
  const activityIds = usages.filter((usage) => usage.targetType === 'activity').map((usage) => usage.targetId);
  const lessonNavById = new Map((await getLessonNavInfoByIds(lessonIds)).map((nav) => [nav.id, nav]));
  const activityNavById = new Map((await getActivityNavInfoByIds(activityIds)).map((nav) => [nav.id, nav]));

  return usages
    .filter((usage) => {
      if (usage.targetType === 'lesson') {
        return lessonNavById.has(usage.targetId);
      }

      if (usage.targetType === 'activity') {
        return activityNavById.has(usage.targetId);
      }

      return true;
    })
    .map((usage) => {
      if (usage.targetType === 'activity') {
        const activityNav = ownNav(activityNavById.get(usage.targetId), orgId);

        return {
          ...usage,
          courseId: activityNav?.courseId ?? null,
          targetTitle: activityNav?.activityTitle ?? null,
          courseTitle: activityNav?.courseTitle ?? null
        };
      }

      const lessonNav = usage.targetType === 'lesson' ? ownNav(lessonNavById.get(usage.targetId), orgId) : undefined;

      return {
        ...usage,
        courseId: lessonNav?.courseId ?? null,
        targetTitle: lessonNav?.lessonTitle ?? null,
        courseTitle: lessonNav?.courseTitle ?? null
      };
    });
}

export async function deleteAssetService(orgId: string, assetId: string) {
  try {
    const asset = await getAssetService(orgId, assetId);
    const platformOrgId = env.PLATFORM_TEMPLATES_ORG_ID;

    if (platformOrgId) {
      const usedByGlobalTemplate = await assetReferencedByGlobalTemplate(assetId, platformOrgId);
      if (usedByGlobalTemplate) {
        throw new AppError(
          'This file is still used in a course template, so it cannot be deleted.',
          ErrorCodes.ASSET_IN_USE,
          409
        );
      }
    }

    const cleanupPayload = await buildAssetStorageCleanupPayload(asset);

    const deleted = await db.transaction(async (tx) => {
      await lockAssetForDelete(assetId, orgId, tx);

      const liveUsages = await resolveLiveAssetUsages(orgId, assetId);
      const blockingUsages = liveUsages.filter((usage) => usage.slotType !== 'lesson_image');
      if (blockingUsages.length > 0) {
        throw new AppError(assetInUseMessage(asset, blockingUsages), ErrorCodes.ASSET_IN_USE, 409);
      }

      return assertAssetExists(await deleteAsset(assetId, orgId, tx));
    });

    if (isRedisConfigured()) {
      await queueAssetStorageCleanup(cleanupPayload);
    } else {
      console.warn('deleteAssetService: Redis not configured, skipping storage cleanup enqueue', {
        assetId,
        cleanupPayload
      });
    }

    return deleted;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to delete asset',
      ErrorCodes.ASSET_DELETE_FAILED,
      500
    );
  }
}

export async function getAssetUsageGraphService(orgId: string, assetId: string) {
  try {
    await getAssetService(orgId, assetId);
    const usages = await resolveLiveAssetUsages(orgId, assetId);

    return {
      usageCount: usages.length,
      usages
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch asset usage',
      ErrorCodes.ASSET_USAGE_FETCH_FAILED,
      500
    );
  }
}

export async function attachAssetService(orgId: string, assetId: string, profileId: string, input: TAssetAttach) {
  try {
    await getAssetService(orgId, assetId);

    if (input.slotType === ACTIVITY_PACKAGE_SLOT) {
      throw new AppError('Attach a package through the activity service', ErrorCodes.VALIDATION_ERROR, 400);
    }

    const alreadyAttached = await assetUsageExistsForTarget(assetId, orgId, input.targetType, input.targetId);
    if (alreadyAttached) {
      throw new AppError('Asset is already attached to this target', ErrorCodes.ASSET_ALREADY_ATTACHED, 409);
    }

    return await createAssetUsage({
      organizationId: orgId,
      assetId,
      targetType: input.targetType,
      targetId: input.targetId,
      slotType: input.slotType,
      slotKey: input.slotKey ?? null,
      position: input.position ?? null,
      createdByProfileId: profileId
    });
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to attach asset',
      ErrorCodes.ASSET_ATTACH_FAILED,
      500
    );
  }
}

export async function detachAssetService(orgId: string, assetId: string, input: TAssetDetach) {
  try {
    await getAssetService(orgId, assetId);

    if (input.slotType === ACTIVITY_PACKAGE_SLOT) {
      throw new AppError('Detach a package through the activity service', ErrorCodes.VALIDATION_ERROR, 400);
    }

    const detached = await deleteAssetUsage(orgId, assetId, input);
    if (!detached) {
      throw new AppError('Asset usage not found', ErrorCodes.ASSET_USAGE_NOT_FOUND, 404);
    }

    return detached;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to detach asset',
      ErrorCodes.ASSET_DETACH_FAILED,
      500
    );
  }
}

export async function exportOrganizationAssetsService(orgId: string, query: TAssetExportQuery) {
  try {
    return await listAssetsForExport(orgId, query);
  } catch (error) {
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to export assets',
      ErrorCodes.ASSET_EXPORT_FAILED,
      500
    );
  }
}

export async function getOrganizationAssetStorageService(orgId: string, query: TAssetStorageQuery) {
  try {
    return await getAssetStorageSummaryByOrg(orgId, query);
  } catch (error) {
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch asset storage summary',
      ErrorCodes.ASSET_STORAGE_FETCH_FAILED,
      500
    );
  }
}

export async function getTranscriptForOrganizationAssetService(
  orgId: string,
  assetId: string
): Promise<TTranscriptResponse | null> {
  try {
    const asset = assertAssetExists(await getAssetById(assetId));

    if (asset.organizationId !== orgId) {
      throw new AppError('Asset not found', ErrorCodes.ASSET_NOT_FOUND, 404);
    }

    const row = await getMediaTranscriptByAsset(assetId, orgId);
    if (!row) {
      return null;
    }

    // Relative path served by `apps/api/src/routes/transcripts`. The
    // dashboard resolves it into a full URL via the same Hono RPC base it
    // uses for HLS, so `<track>` always loads same-origin behind the
    // tenant-router Worker in prod or via CORS-allowed cross-origin in
    // local dev. `vttUrlExpiresAt` is no longer meaningful — leaving it
    // here so existing callers don't break, but it's a far-future stamp.
    return toTranscriptResponse(assetId, row.language, row.segments, row.durationSeconds, row.updatedAt);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch transcript',
      ErrorCodes.ASSET_FETCH_FAILED,
      500
    );
  }
}

/**
 * Build the transcript response. The VTT is rendered on the fly from these
 * segments by `apps/api/src/routes/transcripts`, so the relative path carries
 * a `?v=<updatedAt>` cache-buster to force the `<track>` to reload after an
 * edit. `vttUrlExpiresAt` is no longer meaningful — kept so existing callers
 * don't break.
 */
function toTranscriptResponse(
  assetId: string,
  language: string,
  segments: TTranscriptResponse['segments'],
  durationSeconds: number | null,
  updatedAt: string
): TTranscriptResponse {
  const version = Number.isNaN(Date.parse(updatedAt)) ? '' : `?v=${Date.parse(updatedAt)}`;

  return {
    language,
    segments,
    vttUrl: `/transcripts/${assetId}/track.vtt${version}`,
    vttUrlExpiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
    durationSeconds: durationSeconds ?? null
  };
}

export async function updateTranscriptForOrganizationAssetService(
  orgId: string,
  assetId: string,
  segments: TUpdateTranscript['segments']
): Promise<TTranscriptResponse> {
  try {
    const asset = assertAssetExists(await getAssetById(assetId));

    if (asset.organizationId !== orgId) {
      throw new AppError('Asset not found', ErrorCodes.ASSET_NOT_FOUND, 404);
    }

    const text = segments
      .map((segment) => segment.text.trim())
      .filter(Boolean)
      .join(' ');

    const row = await updateMediaTranscriptContent(assetId, orgId, { segments, text });
    if (!row) {
      throw new AppError('Transcript not found', ErrorCodes.ASSET_NOT_FOUND, 404);
    }

    return toTranscriptResponse(assetId, row.language, row.segments, row.durationSeconds, row.updatedAt);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to update transcript',
      ErrorCodes.ASSET_FETCH_FAILED,
      500
    );
  }
}

// --- HLS playback auth ---

export const HLS_COOKIE_NAME = 'cio_hls';
const HLS_COOKIE_TTL_SECONDS = 15 * 60;
export const HLS_PLAYBACK_URL_TTL_SECONDS = 4 * 60 * 60;
export const HLS_PATH_TOKEN_SEGMENT = 't';

function base64UrlEncode(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);

  return Buffer.from(binary, 'binary').toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

async function hmacSha256(secret: string, message: string): Promise<string> {
  const { createHmac } = await import('crypto');
  const sig = createHmac('sha256', secret).update(message).digest();

  return base64UrlEncode(sig);
}

/**
 * Low-level HMAC mint. Returns `<payload>.<signature>` where payload is
 * base64url(`{aid, exp}`). No entitlement check — callers must verify
 * access before calling this.
 */
export async function mintHlsToken(
  assetId: string,
  ttlSeconds = HLS_COOKIE_TTL_SECONDS
): Promise<{
  token: string;
  expiresAt: string;
  cookieName: string;
  maxAgeSeconds: number;
}> {
  const secret = process.env.HLS_SIGNING_SECRET;
  if (!secret) {
    throw new AppError('HLS signing not configured', ErrorCodes.INTERNAL_ERROR, 503);
  }

  const now = Math.floor(Date.now() / 1000);
  const exp = now + ttlSeconds;
  const payload = base64UrlEncode(Buffer.from(JSON.stringify({ aid: assetId, exp })));
  const signature = await hmacSha256(secret, payload);

  return {
    token: `${payload}.${signature}`,
    expiresAt: new Date(exp * 1000).toISOString(),
    cookieName: `${HLS_COOKIE_NAME}_${assetId}`,
    maxAgeSeconds: ttlSeconds
  };
}

/**
 * An absolute HLS manifest URL carrying its own signed token in the path, for players that cannot send the
 * `cio_hls` cookie. `manifestPath` is the manifest's key relative to the asset, so a nested layout such as
 * `hls/master.m3u8` keeps working. Playlist entries are relative, so every segment request inherits the token.
 * The host is `HLS_PLAYBACK_ORIGIN` when set, so production can serve segments from the edge Worker instead of the API.
 * @throws AppError 503 when HLS signing is not configured.
 */
export async function signHlsPlaybackUrl(
  assetId: string,
  manifestPath = 'master.m3u8'
): Promise<{ url: string; expiresAt: string }> {
  const { token, expiresAt } = await mintHlsToken(assetId, HLS_PLAYBACK_URL_TTL_SECONDS);
  const origin = (process.env.HLS_PLAYBACK_ORIGIN || process.env.PUBLIC_SERVER_URL || '').replace(/\/+$/, '');

  return { url: `${origin}/hls/${assetId}/${HLS_PATH_TOKEN_SEGMENT}/${token}/${manifestPath}`, expiresAt };
}

export interface VerifiedHlsToken {
  assetId: string;
  expSeconds: number;
}

/**
 * Verify a `cio_hls` token. Used by the API's HLS streaming route as an
 * alternative to session auth (in local dev or wherever the request bypasses
 * the tenant-router). Returns the decoded payload on success, null otherwise.
 */
export async function verifyHlsToken(token: string): Promise<VerifiedHlsToken | null> {
  const secret = process.env.HLS_SIGNING_SECRET;
  if (!secret) return null;

  const dot = token.indexOf('.');
  if (dot === -1) return null;

  const payload = token.slice(0, dot);
  const signature = token.slice(dot + 1);

  const expected = await hmacSha256(secret, payload);
  if (expected !== signature) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payload.replaceAll('-', '+').replaceAll('_', '/'), 'base64').toString());
    if (typeof decoded.aid !== 'string' || typeof decoded.exp !== 'number') return null;
    if (decoded.exp <= Math.floor(Date.now() / 1000)) return null;

    return { assetId: decoded.aid, expSeconds: decoded.exp };
  } catch {
    return null;
  }
}

/**
 * Mint a short-lived HMAC-signed cookie scoped to a single assetId. The
 * tenant-router Worker (production) and the API's `/hls/*` streaming route
 * (local dev / fallback) both verify the cookie before serving segments.
 * Format: `<base64url(JSON({aid,exp}))>.<base64url(HMAC-SHA256(payload, secret))>`
 */
export async function issueHlsCookieService(orgId: string, assetId: string) {
  try {
    const asset = assertAssetExists(await getAssetById(assetId, orgId));
    if (!asset.hlsManifestKey) {
      throw new AppError('Asset has no HLS manifest', ErrorCodes.VALIDATION_ERROR, 400);
    }

    return await mintHlsToken(assetId);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to issue HLS cookie',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Public variant: mints the same HMAC cookie without org-membership.
 * Caller must have already verified that the asset is reachable via the
 * given public course/lesson path — typically by walking the public
 * course tree and matching the lesson's video asset id.
 */
export async function issuePublicHlsCookie(assetId: string) {
  const asset = await getAssetById(assetId);
  if (!asset?.hlsManifestKey) {
    throw new AppError('Asset has no HLS manifest', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return await mintHlsToken(assetId);
}

// --- HLS upload lifecycle ---

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function deleteHlsAssetObjectsOnce(bucket: string, prefix: string): Promise<void> {
  const { DeleteObjectsCommand, ListObjectsV2Command } = await import('@aws-sdk/client-s3');
  const client = getS3Client();

  let continuationToken: string | undefined;
  do {
    const listAbortSignal = cleanupAbortSignal();
    const list = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: continuationToken }),
      { abortSignal: listAbortSignal }
    );
    const keys = (list.Contents ?? []).map((entry) => entry.Key).filter((k): k is string => Boolean(k));
    if (keys.length) {
      const deleteAbortSignal = cleanupAbortSignal();
      await client.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true }
        }),
        { abortSignal: deleteAbortSignal }
      );
    }
    continuationToken = list.IsTruncated ? list.NextContinuationToken : undefined;
  } while (continuationToken);
}

async function deleteHlsAssetObjects(bucket: string, prefix: string, maxAttempts = 3): Promise<void> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await deleteHlsAssetObjectsOnce(bucket, prefix);
      return;
    } catch (error) {
      lastError = error;
      console.error(`deleteHlsAssetObjects attempt ${attempt}/${maxAttempts} failed for prefix ${prefix}`, error);
      if (attempt < maxAttempts) {
        await sleepMs(Math.min(500 * 2 ** (attempt - 1), 4000));
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error(`Failed to delete HLS objects under ${prefix}`);
}

async function writeHlsManifestBody(bucket: string, key: string, body: string): Promise<void> {
  const { PutObjectCommand } = await import('@aws-sdk/client-s3');
  const client = getS3Client();
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: 'application/vnd.apple.mpegurl'
    })
  );
}

function stripP1080FromMasterManifest(manifest: string): string {
  const lines = manifest.split('\n');
  const result: string[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]?.trim() ?? '';
    if (line === 'p1080/playlist.m3u8') {
      const previous = result[result.length - 1]?.trim() ?? '';
      if (previous.startsWith('#EXT-X-STREAM-INF')) {
        result.pop();
      }
      continue;
    }

    if (line.startsWith('#EXT-X-STREAM-INF')) {
      const nextLine = lines[index + 1]?.trim() ?? '';
      if (nextLine === 'p1080/playlist.m3u8') {
        index += 1;
        continue;
      }
    }

    result.push(lines[index]!);
  }

  return `${result.join('\n').trimEnd()}\n`;
}

/**
 * Abort a `processing` HLS asset: clean up any partial R2 objects under
 * `videos/{assetId}/` and delete the asset row. Idempotent — caller can
 * fire this from the encoder's catch path without worrying about racing
 * with successful finalize (we refuse to abort `active` assets).
 */
export async function abortHlsAssetService(orgId: string, assetId: string) {
  try {
    const config = getStorageConfig();
    const asset = await getAssetById(assetId, orgId);

    if (!asset) {
      try {
        await deleteHlsAssetObjects(config.bucketVideos, `${assetId}/`);
      } catch (error) {
        console.error('abortHlsAssetService: orphan sweep failed for missing asset row', error);
      }

      throw new AppError('Asset not found', ErrorCodes.ASSET_NOT_FOUND, 404);
    }

    if (asset.status !== 'processing') {
      throw new AppError('Asset is not in processing state', ErrorCodes.VALIDATION_ERROR, 409);
    }

    try {
      await deleteHlsAssetObjects(config.bucketVideos, `${assetId}/`);
    } catch (error) {
      // Object cleanup is best-effort — log and continue so the orphaned
      // DB row still gets removed. Stale R2 objects can be swept later.
      console.error('abortHlsAssetService: failed to delete R2 objects', error);
    }

    const deleted = await deleteAsset(assetId, orgId);
    return assertAssetExists(deleted);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to abort HLS asset',
      ErrorCodes.ASSET_DELETE_FAILED,
      500
    );
  }
}

/**
 * Drop a failed manual p1080 rendition: delete partial `p1080/` objects,
 * restore the master manifest if it was patched, and reset rendition metadata.
 */
export async function abortHls1080RenditionService(orgId: string, assetId: string) {
  try {
    const asset = assertAssetExists(await getAssetById(assetId, orgId));
    if (asset.status !== 'active' || !asset.hlsManifestKey) {
      throw new AppError('Asset has no active HLS manifest', ErrorCodes.VALIDATION_ERROR, 409);
    }

    const config = getStorageConfig();
    try {
      await deleteHlsAssetObjects(config.bucketVideos, `${assetId}/p1080/`);
    } catch (error) {
      console.error('abortHls1080RenditionService: failed to delete p1080 objects', error);
    }

    const manifestKey = asset.hlsManifestKey;
    const manifestBody = await readHlsManifestBody(config.bucketVideos, manifestKey);
    const strippedManifest = stripP1080FromMasterManifest(manifestBody);
    if (strippedManifest !== manifestBody) {
      await writeHlsManifestBody(config.bucketVideos, manifestKey, strippedManifest);
    }

    const metadata = readHlsAssetMetadata(asset);
    const renditions = (metadata.hlsRenditions ?? []).filter((rendition) => rendition !== 'p1080');
    const mergedMetadata = {
      ...(typeof asset.metadata === 'object' && asset.metadata !== null && !Array.isArray(asset.metadata)
        ? asset.metadata
        : {}),
      hlsRenditions: renditions,
      hls1080Status: 'none' as THls1080Status
    };

    const updated = await updateAsset(assetId, orgId, { metadata: mergedMetadata });
    return assertAssetExists(updated);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to abort 1080p HLS rendition',
      ErrorCodes.ASSET_UPDATE_FAILED,
      500
    );
  }
}

const HLS_CONTENT_TYPES: Record<string, string> = {
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.ts': 'video/mp2t',
  '.m4s': 'video/iso.segment',
  '.mp4': 'video/mp4',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png'
};

function contentTypeFor(path: string, overrides?: Record<string, string>): string {
  const dotIndex = path.lastIndexOf('.');
  if (dotIndex === -1) return 'application/octet-stream';

  const ext = path.slice(dotIndex).toLowerCase();
  return overrides?.[ext] ?? HLS_CONTENT_TYPES[ext] ?? 'application/octet-stream';
}

export async function initHlsAssetService(orgId: string, profileId: string, data: TInitHlsAsset) {
  await assertVideoUploadPlan(orgId);
  await assertStorageCapacityOrThrow(orgId, data.byteSize);

  try {
    const asset = await createHlsAssetPlaceholder({
      organizationId: orgId,
      createdByProfileId: profileId,
      title: data.title ?? data.fileName,
      byteSize: data.byteSize,
      mimeType: data.mimeType
    });

    return {
      assetId: asset.id,
      keyPrefix: `${asset.id}/hls`
    };
  } catch (error) {
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to init HLS asset',
      ErrorCodes.ASSET_CREATE_FAILED,
      500
    );
  }
}

/**
 * Returns presigned PUT URLs for a list of relative paths under
 * `videos/{assetId}/hls/`. Caller owns the layout — we only enforce that
 * paths stay scoped to the asset's own prefix.
 */
export async function batchPresignHlsService(
  orgId: string,
  assetId: string,
  data: TBatchPresignHls,
  options?: { allowActive?: boolean }
) {
  try {
    const asset = assertAssetExists(await getAssetById(assetId, orgId));
    if (asset.status !== 'processing' && !(options?.allowActive && asset.status === 'active')) {
      throw new AppError('Asset is not in processing state', ErrorCodes.VALIDATION_ERROR, 409);
    }

    const config = getStorageConfig();
    const prefix = `${assetId}/`;

    for (const relativePath of data.paths) {
      if (relativePath.includes('..') || relativePath.startsWith('/')) {
        throw new AppError(`Invalid path: ${relativePath}`, ErrorCodes.VALIDATION_ERROR, 400);
      }
    }

    // Sign all paths in parallel — sequential getSignedUrl calls for a
    // 5-minute video produce ~225 segments × ~5ms each = >1s of needless
    // serialised RTT before the encoder can start uploading anything.
    const results = await Promise.all(
      data.paths.map(async (relativePath) => {
        const fileKey = `${prefix}${relativePath}`;
        const contentType = contentTypeFor(relativePath, data.contentTypeByExtension);
        const url = await generateUploadPresignedUrl(fileKey, config.bucketVideos, contentType);
        return { relativePath, fileKey, url };
      })
    );

    const urls: Record<string, string> = {};
    const keysByPath: Record<string, string> = {};
    for (const { relativePath, fileKey, url } of results) {
      urls[relativePath] = url;
      keysByPath[relativePath] = fileKey;
    }

    return { urls, keys: keysByPath };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to presign HLS uploads',
      ErrorCodes.ASSET_UPDATE_FAILED,
      500
    );
  }
}

async function sumHlsAssetBytes(bucket: string, prefix: string): Promise<number> {
  const { ListObjectsV2Command } = await import('@aws-sdk/client-s3');
  const client = getS3Client();

  let total = 0;
  let continuationToken: string | undefined;
  do {
    const list = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: continuationToken })
    );
    total += (list.Contents ?? []).reduce((sum, entry) => sum + (entry.Size ?? 0), 0);
    continuationToken = list.IsTruncated ? list.NextContinuationToken : undefined;
  } while (continuationToken);

  return total;
}

async function rejectHlsAssetOverLimit(
  orgId: string,
  assetId: string,
  bucket: string,
  prefix: string,
  error: unknown
): Promise<never> {
  try {
    await deleteHlsAssetObjects(bucket, prefix);
  } catch (cleanupError) {
    console.error('finalizeHlsAssetService: failed to delete rejected HLS objects', cleanupError);
  }

  await deleteAsset(assetId, orgId);

  throw error;
}

export async function finalizeHlsAssetService(
  orgId: string,
  assetId: string,
  profileId: string,
  data: TFinalizeHlsAsset
) {
  try {
    const asset = assertAssetExists(await getAssetById(assetId, orgId));
    if (asset.status !== 'processing') {
      throw new AppError('Asset is not in processing state', ErrorCodes.VALIDATION_ERROR, 409);
    }

    const config = getStorageConfig();
    const prefix = `${assetId}/`;
    if (!data.manifestKey.startsWith(prefix)) {
      throw new AppError('Manifest key must live under the asset prefix', ErrorCodes.VALIDATION_ERROR, 400);
    }

    if (data.audioKey && !data.audioKey.startsWith(prefix)) {
      throw new AppError('Audio key must live under the asset prefix', ErrorCodes.VALIDATION_ERROR, 400);
    }

    // Thumbnails come pre-uploaded via /media/image, which returns absolute
    // URLs. We persist them as-is rather than treating them as storage keys.
    const thumbnailUrl = data.thumbnailUrl ?? asset.thumbnailUrl ?? null;
    const thumbnailCandidates = data.thumbnailCandidateUrls?.length
      ? data.thumbnailCandidateUrls
      : (asset.thumbnailCandidates ?? []);

    const hls1080Status: THls1080Status = data.hls1080Status ?? 'none';
    const metadata = {
      ...(typeof asset.metadata === 'object' && asset.metadata !== null && !Array.isArray(asset.metadata)
        ? asset.metadata
        : {}),
      videoCodec: data.videoCodec ?? null,
      audioCodec: data.audioCodec ?? null,
      format: 'hls',
      ...(data.sourceWidth != null ? { sourceWidth: data.sourceWidth } : {}),
      ...(data.sourceHeight != null ? { sourceHeight: data.sourceHeight } : {}),
      ...(data.hlsRenditions?.length ? { hlsRenditions: data.hlsRenditions } : {}),
      hls1080Status
    };

    const measuredBytes = await sumHlsAssetBytes(config.bucketVideos, prefix);
    if (measuredBytes <= 0) {
      throw new AppError('No uploaded HLS files found for this asset', ErrorCodes.VALIDATION_ERROR, 409);
    }

    const reservedBytes = Number(asset.byteSize ?? 0);
    try {
      await assertStorageCapacityOrThrow(orgId, Math.max(0, measuredBytes - reservedBytes));
    } catch (error) {
      if (error instanceof AppError && error.code === ErrorCodes.STORAGE_LIMIT_REACHED) {
        return await rejectHlsAssetOverLimit(orgId, assetId, config.bucketVideos, prefix, error);
      }

      throw error;
    }

    const updated = await finalizeHlsAssetQuery(assetId, orgId, {
      manifestKey: data.manifestKey,
      audioKey: data.audioKey ?? null,
      durationSeconds: data.durationSeconds != null ? Math.round(data.durationSeconds) : null,
      aspectRatio: data.aspectRatio ?? null,
      byteSize: measuredBytes,
      thumbnailUrl,
      thumbnailCandidates,
      metadata
    });

    const finalized = assertAssetExists(updated);

    return finalized;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to finalize HLS asset',
      ErrorCodes.ASSET_UPDATE_FAILED,
      500
    );
  }
}

type HlsAssetMetadata = {
  sourceWidth?: number;
  sourceHeight?: number;
  hlsRenditions?: string[];
  hls1080Status?: THls1080Status;
  format?: string;
};

function readHlsAssetMetadata(asset: { metadata: unknown }): HlsAssetMetadata {
  if (typeof asset.metadata !== 'object' || asset.metadata === null || Array.isArray(asset.metadata)) {
    return {};
  }

  return asset.metadata as HlsAssetMetadata;
}

function isAllowedHls1080Path(relativePath: string): boolean {
  if (relativePath === 'master.m3u8') return true;
  if (!relativePath.startsWith('p1080/')) return false;
  if (relativePath.includes('..') || relativePath.startsWith('/')) return false;

  return true;
}

function assertHls1080Eligible(
  asset: Awaited<ReturnType<typeof getAssetById>>,
  options?: { probeSourceHeight?: number }
) {
  const resolved = assertAssetExists(asset);
  if (!resolved.hlsManifestKey) {
    throw new AppError('Asset has no HLS manifest', ErrorCodes.VALIDATION_ERROR, 400);
  }

  if (resolved.status !== 'active') {
    throw new AppError('Asset must be active', ErrorCodes.VALIDATION_ERROR, 409);
  }

  const metadata = readHlsAssetMetadata(resolved);
  const renditions = metadata.hlsRenditions ?? [];
  if (renditions.includes('p1080')) {
    throw new AppError('1080p rendition already exists', ErrorCodes.VALIDATION_ERROR, 409);
  }

  const storedSourceHeight = metadata.sourceHeight;
  const effectiveSourceHeight = options?.probeSourceHeight ?? storedSourceHeight;
  if (effectiveSourceHeight == null) {
    return { asset: resolved, metadata, sourceHeightKnown: false as const };
  }

  if (effectiveSourceHeight < 1080) {
    throw new AppError('Source video does not support 1080p', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return { asset: resolved, metadata, sourceHeightKnown: true as const };
}

/**
 * Presign PUT URLs for a manual p1080 rendition on an active HLS asset.
 * Only paths under `p1080/` and the root `master.m3u8` are accepted.
 */
export async function batchPresignHls1080Service(orgId: string, assetId: string, data: TBatchPresignHls1080) {
  try {
    const asset = await getAssetById(assetId, orgId);
    assertHls1080Eligible(asset);

    for (const relativePath of data.paths) {
      if (!isAllowedHls1080Path(relativePath)) {
        throw new AppError(`Invalid 1080p path: ${relativePath}`, ErrorCodes.VALIDATION_ERROR, 400);
      }
    }

    return await batchPresignHlsService(orgId, assetId, data, { allowActive: true });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to presign 1080p HLS uploads',
      ErrorCodes.ASSET_UPDATE_FAILED,
      500
    );
  }
}

async function readHlsManifestBody(bucket: string, key: string): Promise<string> {
  const { GetObjectCommand } = await import('@aws-sdk/client-s3');
  const client = getS3Client();
  const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const body = await response.Body?.transformToString('utf-8');
  if (!body) {
    throw new AppError('HLS manifest is empty', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return body;
}

/**
 * Finalize a browser-generated p1080 rendition: verify the master manifest
 * references `p1080/playlist.m3u8`, then persist rendition metadata.
 */
export async function finalizeHls1080Service(orgId: string, assetId: string, data: TFinalizeHls1080) {
  try {
    const asset = await getAssetById(assetId, orgId);
    const eligibility = assertHls1080Eligible(asset, { probeSourceHeight: data.sourceHeight });
    const { asset: resolved, metadata } = eligibility;

    if (!eligibility.sourceHeightKnown) {
      if (data.sourceHeight == null) {
        throw new AppError(
          'Source resolution is unknown for this asset — select the original video file to verify 1080p support',
          ErrorCodes.VALIDATION_ERROR,
          400
        );
      }

      if (data.sourceHeight < 1080) {
        throw new AppError('Source video does not support 1080p', ErrorCodes.VALIDATION_ERROR, 400);
      }
    }

    const config = getStorageConfig();
    const manifestKey = resolved.hlsManifestKey!;
    const manifestBody = await readHlsManifestBody(config.bucketVideos, manifestKey);
    if (!manifestBody.includes('p1080/playlist.m3u8')) {
      throw new AppError('Master manifest does not include 1080p rendition', ErrorCodes.VALIDATION_ERROR, 400);
    }

    const renditions = [...(metadata.hlsRenditions ?? [])];
    if (!renditions.includes('p1080')) {
      renditions.push('p1080');
    }

    const mergedMetadata = {
      ...(typeof resolved.metadata === 'object' && resolved.metadata !== null && !Array.isArray(resolved.metadata)
        ? resolved.metadata
        : {}),
      ...(metadata.sourceWidth == null && data.sourceWidth != null ? { sourceWidth: data.sourceWidth } : {}),
      ...(metadata.sourceHeight == null && data.sourceHeight != null ? { sourceHeight: data.sourceHeight } : {}),
      hlsRenditions: renditions,
      hls1080Status: 'ready' as const
    };

    const updated = await finalizeHls1080Rendition(assetId, orgId, {
      byteSize: (resolved.byteSize ?? 0) + data.additionalByteSize,
      metadata: mergedMetadata
    });

    return assertAssetExists(updated);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to finalize 1080p HLS rendition',
      ErrorCodes.ASSET_UPDATE_FAILED,
      500
    );
  }
}

export async function getYouTubeMetadataService(_orgId: string, query: TYouTubeMetadataQuery) {
  const videoId = getYoutubeVideoId(query.url);
  if (!videoId) {
    throw new AppError('Invalid YouTube URL', ErrorCodes.VALIDATION_ERROR, 400, 'url');
  }

  const sourceUrl = `https://www.youtube.com/watch?v=${videoId}`;

  try {
    const [oembed, watchPageMetadata] = await Promise.all([
      fetchYouTubeOEmbed(sourceUrl),
      fetchYouTubeWatchPageMetadata(videoId)
    ]);

    return {
      videoId,
      sourceUrl,
      title: oembed.title ?? watchPageMetadata.title ?? 'YouTube video',
      durationSeconds: watchPageMetadata.durationSeconds,
      thumbnailUrl:
        oembed.thumbnailUrl ?? watchPageMetadata.thumbnailUrl ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
    };
  } catch (error) {
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch YouTube metadata',
      ErrorCodes.ASSET_FETCH_FAILED,
      500
    );
  }
}

export async function getVimeoMetadataService(_orgId: string, query: TVimeoMetadataQuery) {
  const details = extractVimeoDetails(query.url);
  if (!details) {
    throw new AppError('Invalid Vimeo URL', ErrorCodes.VALIDATION_ERROR, 400, 'url');
  }

  const sourceUrl = toCanonicalVimeoUrl(details);
  if (!sourceUrl) {
    throw new AppError('Invalid Vimeo URL', ErrorCodes.VALIDATION_ERROR, 400, 'url');
  }

  try {
    const oembed = await fetchVimeoOEmbed(sourceUrl);
    const title = oembed.title ?? 'Vimeo video';
    const durationSeconds = oembed.durationSeconds;
    const thumbnailUrl = oembed.thumbnailUrl;
    const authorName = oembed.authorName;
    const hash = details.hash ?? null;

    return {
      videoId: details.videoId,
      hash,
      sourceUrl,
      title,
      durationSeconds,
      thumbnailUrl,
      authorName
    };
  } catch (error) {
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch Vimeo metadata',
      ErrorCodes.ASSET_FETCH_FAILED,
      500
    );
  }
}

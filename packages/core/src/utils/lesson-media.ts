import { dedupe, resolveVideoThumbnailUrl } from '@cio/utils';
import { getFileUploadTypeKeyForMimeType } from '@cio/utils/file-upload';
import { enrichObjectsWithUrls, extractKeysFromObjects } from './presigned-urls';
import { generateDocumentDownloadPresignedUrls, generateVideoDownloadPresignedUrls } from './s3';

import { getAssetsByIds } from '@cio/db/queries/assets';
import type { DbOrTxClient } from '@cio/db/drizzle';
import type { LessonById } from '@cio/db/queries/lesson';
import type { TLesson } from '@cio/db/types';
import { queueVimeoBackfill } from '../services/assets/assets';

// Extract types from schema
export type LessonVideo = NonNullable<TLesson['videos']>[number];
export type LessonDocument = NonNullable<TLesson['documents']>[number];

function mapProviderToVideoType(provider: string): LessonVideo['type'] {
  if (provider === 'youtube') return 'youtube';
  if (provider === 'vimeo') return 'vimeo';
  if (provider === 'google_drive') return 'google_drive';
  if (provider === 'generic' || provider === 'external_url') return 'generic';
  return 'upload';
}

function mapAssetMimeTypeToDocumentType(mimeType: string | null, fallbackType: LessonDocument['type']) {
  if (!mimeType) {
    return fallbackType;
  }

  return getFileUploadTypeKeyForMimeType(mimeType) ?? fallbackType;
}

function withResolvedThumbnail(video: LessonVideo, assetThumbnailUrl: string | null): LessonVideo {
  const thumbnailUrl = resolveVideoThumbnailUrl(video, assetThumbnailUrl);
  if (!thumbnailUrl) return video;

  return { ...video, metadata: { ...(video.metadata ?? {}), thumbnailUrl } };
}

function applyCanonicalVideoMetadata(
  videos: LessonVideo[],
  assets: Awaited<ReturnType<typeof getAssetsByIds>>
): LessonVideo[] {
  const assetsById = new Map(assets.map((asset) => [asset.id, asset]));

  return videos.map((video) => {
    const asset = video.assetId ? assetsById.get(video.assetId) : undefined;
    if (!asset) {
      return withResolvedThumbnail(video, null);
    }

    const assetMetadata =
      typeof asset.metadata === 'object' && asset.metadata !== null && !Array.isArray(asset.metadata)
        ? (asset.metadata as Record<string, unknown>)
        : {};

    const mergedMetadata = {
      ...(video.metadata ?? {}),
      title: asset.title ?? video.metadata?.title,
      description: asset.description ?? video.metadata?.description,
      thumbnailUrl: resolveVideoThumbnailUrl(video, asset.thumbnailUrl) ?? undefined,
      duration: asset.durationSeconds ?? video.metadata?.duration,
      aspectRatio: asset.aspectRatio ?? video.metadata?.aspectRatio,
      ...(typeof assetMetadata.sourceWidth === 'number' ? { sourceWidth: assetMetadata.sourceWidth } : {}),
      ...(typeof assetMetadata.sourceHeight === 'number' ? { sourceHeight: assetMetadata.sourceHeight } : {}),
      ...(Array.isArray(assetMetadata.hlsRenditions) ? { hlsRenditions: assetMetadata.hlsRenditions } : {}),
      ...(typeof assetMetadata.hls1080Status === 'string' ? { hls1080Status: assetMetadata.hls1080Status } : {})
    };

    const canonical = {
      ...video,
      type: mapProviderToVideoType(asset.provider),
      key: asset.storageKey ?? video.key,
      link: asset.provider === 'upload' ? video.link : (asset.sourceUrl ?? video.link),
      fileName: asset.title ?? video.fileName,
      metadata: mergedMetadata
    };

    return asset.hlsManifestKey ? playFromHlsManifest(canonical, asset.hlsManifestKey) : canonical;
  });
}

/**
 * Point a video at its HLS manifest instead of its source file.
 *
 * @returns the video with no `key`, so {@link enrichLessonWithPresignedUrls}
 * leaves its link alone rather than replacing it with a signed source URL.
 */
function playFromHlsManifest(video: LessonVideo, manifestKey: string): LessonVideo {
  const { key: _sourceKey, ...withoutSourceKey } = video;
  // `hls` is carried by the metadata catchall, which the inferred type omits.
  const metadata = { ...(video.metadata ?? {}), hls: true } as LessonVideo['metadata'];

  return {
    ...withoutSourceKey,
    link: `/hls/${manifestKey}`.replace(/\/{2,}/g, '/'),
    metadata
  };
}

function applyCanonicalDocumentMetadata(
  documents: LessonDocument[],
  assets: Awaited<ReturnType<typeof getAssetsByIds>>
): LessonDocument[] {
  if (assets.length === 0) {
    return documents;
  }

  const assetsById = new Map(assets.map((asset) => [asset.id, asset]));

  return documents.map((document) => {
    if (!document.assetId) {
      return document;
    }

    const asset = assetsById.get(document.assetId);
    if (!asset) {
      return document;
    }

    return {
      ...document,
      type: mapAssetMimeTypeToDocumentType(asset.mimeType, document.type),
      key: asset.storageKey ?? document.key,
      link: asset.provider === 'upload' ? document.link : (asset.sourceUrl ?? document.link),
      name: asset.title ?? document.name,
      size: asset.byteSize ?? document.size
    };
  });
}

export interface LessonMedia {
  videos: LessonVideo[];
  documents: LessonDocument[];
}

/**
 * Applies canonical asset metadata and presigned URLs to videos and documents.
 * @returns new arrays in the same order and length as the inputs.
 */
export async function enrichLessonMedia(
  { videos, documents }: LessonMedia,
  dbClient?: DbOrTxClient
): Promise<LessonMedia> {
  const videoAssetIds = videos.map((video) => video.assetId).filter((assetId): assetId is string => Boolean(assetId));
  const documentAssetIds = documents
    .map((document) => document.assetId)
    .filter((assetId): assetId is string => Boolean(assetId));
  const assetIds = dedupe([...videoAssetIds, ...documentAssetIds]);
  const canonicalAssets = assetIds.length ? await getAssetsByIds(assetIds, undefined, dbClient) : [];
  for (const asset of canonicalAssets) {
    queueVimeoBackfill(asset);
  }

  const canonicalVideos = applyCanonicalVideoMetadata(videos, canonicalAssets);
  const canonicalDocuments = applyCanonicalDocumentMetadata(documents, canonicalAssets);

  const videoKeys = extractKeysFromObjects(canonicalVideos.filter((video) => video.type === 'upload'));
  const docKeys = extractKeysFromObjects(canonicalDocuments);

  if (videoKeys.length === 0 && docKeys.length === 0) {
    return { videos: canonicalVideos, documents: canonicalDocuments };
  }

  const [videoUrls, docUrls] = await Promise.all([
    generateVideoDownloadPresignedUrls(videoKeys),
    generateDocumentDownloadPresignedUrls(docKeys)
  ]);

  return {
    videos: enrichObjectsWithUrls<LessonVideo>(canonicalVideos, videoUrls),
    documents: enrichObjectsWithUrls<LessonDocument>(canonicalDocuments, docUrls)
  };
}

/**
 * Enriches lesson with presigned URLs for videos and documents
 * @param lesson Lesson to enrich
 * @returns Lesson with presigned URLs added
 */
export async function enrichLessonWithPresignedUrls(lesson: LessonById): Promise<LessonById> {
  const media = await enrichLessonMedia({ videos: lesson.videos || [], documents: lesson.documents || [] });

  return { ...lesson, ...media };
}

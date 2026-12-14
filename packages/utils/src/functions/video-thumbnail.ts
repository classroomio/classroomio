import { getYoutubeVideoId } from './youtube';

export interface VideoThumbnailSource {
  type?: string | null;
  link?: string | null;
}

export function youtubeThumbnailUrl(link?: string | null): string | null {
  const videoId = getYoutubeVideoId(link ?? '');
  if (!videoId) return null;

  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

/**
 * Single source of truth for a lesson video's thumbnail: the asset's thumbnail,
 * else the YouTube-derived image, else null.
 */
export function resolveVideoThumbnailUrl(
  video: VideoThumbnailSource,
  assetThumbnailUrl?: string | null
): string | null {
  if (assetThumbnailUrl) return assetThumbnailUrl;

  return youtubeThumbnailUrl(video.link);
}

export interface ThumbnailSourceAsset {
  kind: string;
  provider: string;
  storageKey?: string | null;
  hlsManifestKey?: string | null;
  metadata?: unknown;
}

function firstHlsRendition(metadata: unknown): string | null {
  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) return null;

  const renditions = (metadata as { hlsRenditions?: unknown }).hlsRenditions;
  if (!Array.isArray(renditions)) return null;

  const first = renditions.find((rendition): rendition is string => typeof rendition === 'string' && !!rendition);

  return first ?? null;
}

/**
 * The storage object frames can be cut from: the uploaded file, else the playlist of the lowest HLS rendition.
 *
 * @returns null when the asset is not an upload or no source object is recorded.
 */
export function getThumbnailSourceKey(asset: ThumbnailSourceAsset): string | null {
  if (asset.kind !== 'video' || asset.provider !== 'upload') return null;
  if (asset.storageKey) return asset.storageKey;

  const rendition = firstHlsRendition(asset.metadata);
  if (!asset.hlsManifestKey || !rendition) return null;

  const folder = asset.hlsManifestKey.split('/').slice(0, -1).join('/');

  return folder ? `${folder}/${rendition}/playlist.m3u8` : `${rendition}/playlist.m3u8`;
}

import { isValidYoutubeUrl, youtubeThumbnailUrl } from '@cio/utils';
import type { LandingHeroVideo } from '@cio/ui/custom/org-landing-page';
import type { THeroVideo, TPublicHeroVideo } from '@cio/utils/validation/media';
import { mintHlsCookie, resolveHlsUrl } from '$features/course/components/lesson/video/hls-playback';
import { libraryAssetCache } from '$features/media/api/library-asset-cache.svelte';
import { presignApi } from '$features/course/api/presign.svelte';
import { t } from '$lib/utils/functions/translations';

type PickedVideo = THeroVideo & { watchEnforced?: boolean };

function youtubeThumbnail(link: string): string | null {
  if (!isValidYoutubeUrl(link)) return null;

  return youtubeThumbnailUrl(link);
}

function isHlsLink(video: THeroVideo): boolean {
  return video.metadata?.hls === true || /^\/?hls\//.test(video.link);
}

/** The poster to show for a stored hero video, if it has one. */
export function getHeroVideoThumbnail(video: THeroVideo): string | null {
  const assetThumbnail = video.assetId ? libraryAssetCache.get(video.assetId)?.thumbnailUrl : undefined;
  if (assetThumbnail) return assetThumbnail;

  const storedThumbnail = video.metadata?.thumbnailUrl;
  if (typeof storedThumbnail === 'string' && storedThumbnail) return storedThumbnail;

  return youtubeThumbnail(video.link);
}

/** The display name of a stored hero video. */
export function getHeroVideoTitle(video: THeroVideo): string {
  return video.metadata?.title || video.fileName || video.link || t.get('landing_hero_video.untitled');
}

/** A hero video the API already signed for visitors, in the shape the landing page themes play. */
export function toLandingHeroVideo(video: TPublicHeroVideo | null | undefined): LandingHeroVideo | undefined {
  if (!video) return undefined;

  return {
    ...video,
    playLabel: t.get('landing_hero_video.play'),
    playbackErrorLabel: t.get('course.navItem.lessons.materials.tabs.video.playback_error'),
    playbackReloadLabel: t.get('course.navItem.lessons.materials.tabs.video.playback_reload')
  };
}

async function presignUploadLink(key: string): Promise<string | null> {
  const urls = await presignApi.getVideoDownloadUrls([key]);

  return urls[key] ?? null;
}

/**
 * A stored hero video, played in an editor preview by a signed-in member of the organization.
 * An HLS upload mints the member's playback cookie before it loads. A plain upload gets a fresh
 * download link on play, because the stored one is empty or has expired.
 */
export function previewLandingHeroVideo(video: THeroVideo | null | undefined): LandingHeroVideo | undefined {
  const uploadKey = video?.type === 'upload' && video.key ? video.key : null;
  if (!video || (!video.link && !uploadKey)) return undefined;

  const hls = video.type === 'upload' && isHlsLink(video);
  const assetId = video.assetId;
  if (assetId) libraryAssetCache.ensureLoaded(assetId);
  const url = hls ? resolveHlsUrl(video.link) : video.link;
  const onBeforeHlsLoad = hls && assetId ? () => mintHlsCookie(assetId) : undefined;
  const resolveUrl = !hls && uploadKey ? () => presignUploadLink(uploadKey) : undefined;

  return {
    type: video.type,
    url,
    hls,
    thumbnailUrl: getHeroVideoThumbnail(video),
    title: video.metadata?.title ?? video.fileName ?? null,
    playLabel: t.get('landing_hero_video.play'),
    playbackErrorLabel: t.get('course.navItem.lessons.materials.tabs.video.playback_error'),
    playbackReloadLabel: t.get('course.navItem.lessons.materials.tabs.video.playback_reload'),
    onBeforeHlsLoad,
    resolveUrl
  };
}

/** The hero video to store for a video the add-video modal produced. */
export function toStoredHeroVideo(video: PickedVideo): THeroVideo {
  const { watchEnforced: _watchEnforced, ...stored } = video;

  return stored;
}

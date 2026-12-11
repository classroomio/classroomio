import { AppError, ErrorCodes } from '@api/utils/errors';
import type { TAsset } from '@db/types';
import { getAssetsByIds } from '@cio/db/queries/assets';
import { getOrgIdByCourseId } from '@cio/db/queries/course';
import {
  getVimeoMetadataService,
  getYouTubeMetadataService,
  signHlsPlaybackUrl
} from '@cio/core/services/assets/assets';
import { generateVideoDownloadPresignedUrls } from '@cio/core/utils/s3';
import { getYoutubeVideoId, isValidVimeoUrl, isValidYoutubeUrl } from '@cio/utils/functions';
import { ZHeroVideo } from '@cio/utils/validation/media';
import type { THeroVideo, THeroVideoInput, TPublicHeroVideo } from '@cio/utils/validation/media';
import type { TCourseLandingPageUpdate } from '@cio/utils/validation/course';

async function getOrgAsset(assetId: string, orgId: string): Promise<TAsset | null> {
  const assets = await getAssetsByIds([assetId], orgId);

  return assets[0] ?? null;
}

function youtubeThumbnail(link: string): string | null {
  const videoId = getYoutubeVideoId(link);

  return videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null;
}

/** The manifest's path under its asset folder, as `signHlsPlaybackUrl` expects it. */
function manifestPathOf(asset: TAsset): string {
  const manifestKey = asset.hlsManifestKey ?? '';
  const prefix = `${asset.id}/`;

  return manifestKey.startsWith(prefix) ? manifestKey.slice(prefix.length) : 'master.m3u8';
}

/**
 * Turns a stored hero video into what an anonymous visitor can play. An uploaded video plays only when its
 * asset belongs to `orgId`: an HLS asset gets a signed manifest URL, a plain upload a presigned link.
 * @returns null when there is nothing playable.
 */
export async function resolvePublicHeroVideo(
  video: THeroVideo | null | undefined,
  orgId: string
): Promise<TPublicHeroVideo | null> {
  if (!video) return null;

  const title = video.metadata?.title ?? video.fileName ?? null;
  const storedThumbnail = video.metadata?.thumbnailUrl ?? null;

  if (video.type !== 'upload') {
    if (!video.link) return null;

    const thumbnailUrl = storedThumbnail ?? (video.type === 'youtube' ? youtubeThumbnail(video.link) : null);

    return { type: video.type, url: video.link, hls: false, thumbnailUrl, title };
  }

  if (!video.assetId) return null;

  const asset = await getOrgAsset(video.assetId, orgId);
  if (!asset) return null;

  const thumbnailUrl = storedThumbnail ?? asset.thumbnailUrl ?? null;
  const assetTitle = title ?? asset.title ?? null;

  if (asset.hlsManifestKey) {
    const { url } = await signHlsPlaybackUrl(asset.id, manifestPathOf(asset));

    return { type: 'upload', url, hls: true, thumbnailUrl, title: assetTitle };
  }

  if (!asset.storageKey) return null;

  const urls = await generateVideoDownloadPresignedUrls([asset.storageKey]);
  const signedLink = urls[asset.storageKey];
  if (!signedLink) return null;

  return { type: 'upload', url: signedLink, hls: false, thumbnailUrl, title: assetTitle };
}

/**
 * Rejects a hero video whose asset belongs to another organization, so an admin cannot put
 * someone else's upload on their page.
 * @throws AppError 400 when the asset is not in `orgId`.
 */
export async function assertHeroVideoInOrg(video: THeroVideo | null | undefined, orgId: string): Promise<void> {
  if (!video?.assetId) return;

  const asset = await getOrgAsset(video.assetId, orgId);
  if (!asset || asset.kind !== 'video') {
    throw new AppError('Hero video not found in this organization', ErrorCodes.VALIDATION_ERROR, 400, 'heroVideo');
  }
}

/**
 * {@link assertHeroVideoInOrg} for a course's hero video, against the organization that owns the course.
 * @throws AppError 400 when the asset is not in the course's organization.
 */
export async function assertCourseHeroVideoInOrg(
  courseId: string,
  video: THeroVideo | null | undefined
): Promise<void> {
  if (!video?.assetId) return;

  const orgId = await getOrgIdByCourseId(courseId);
  if (!orgId) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  await assertHeroVideoInOrg(video, orgId);
}

async function heroVideoFromLink(url: string, orgId: string): Promise<THeroVideo> {
  const createdAt = new Date().toISOString();

  if (isValidYoutubeUrl(url)) {
    const youtube = await getYouTubeMetadataService(orgId, { url }).catch(() => null);
    const link = youtube?.sourceUrl ?? url;
    const thumbnailUrl = youtube?.thumbnailUrl ?? youtubeThumbnail(url) ?? undefined;

    return { type: 'youtube', link, metadata: { createdAt, title: youtube?.title, thumbnailUrl } };
  }

  if (isValidVimeoUrl(url)) {
    const vimeo = await getVimeoMetadataService(orgId, { url }).catch(() => null);
    const link = vimeo?.sourceUrl ?? url;
    const thumbnailUrl = vimeo?.thumbnailUrl ?? undefined;
    const hash = vimeo?.hash ?? undefined;

    return { type: 'vimeo', link, metadata: { createdAt, title: vimeo?.title, thumbnailUrl, hash } };
  }

  return { type: 'generic', link: url, metadata: { createdAt } };
}

function heroVideoFromAsset(asset: TAsset): THeroVideo {
  const title = asset.title ?? undefined;
  const thumbnailUrl = asset.thumbnailUrl ?? undefined;

  if (asset.provider === 'upload') {
    const isHls = Boolean(asset.hlsManifestKey);
    const link = isHls ? `/hls/${asset.hlsManifestKey}`.replace(/\/{2,}/g, '/') : '';

    return {
      type: 'upload',
      link,
      assetId: asset.id,
      ...(asset.storageKey && !isHls ? { key: asset.storageKey } : {}),
      fileName: title,
      metadata: { title, thumbnailUrl, ...(isHls ? { hls: true } : {}) }
    };
  }

  const type =
    asset.provider === 'youtube' || asset.provider === 'vimeo' || asset.provider === 'google_drive'
      ? asset.provider
      : 'generic';

  return {
    type,
    link: asset.sourceUrl ?? '',
    assetId: asset.id,
    fileName: title,
    metadata: { title, thumbnailUrl }
  };
}

/**
 * Builds the stored hero video from what a public API caller sent: a video link, or a library video by id.
 * @throws AppError 400 when the asset is not a video in `orgId`, or the result is not a valid video.
 */
export async function buildHeroVideoFromInput(input: THeroVideoInput, orgId: string): Promise<THeroVideo | null> {
  if (input === null) return null;

  if ('url' in input) {
    return heroVideoFromLink(input.url, orgId);
  }

  const asset = await getOrgAsset(input.assetId, orgId);
  if (!asset || asset.kind !== 'video') {
    throw new AppError('Video not found in the media library', ErrorCodes.VALIDATION_ERROR, 400, 'assetId');
  }

  const parsed = ZHeroVideo.safeParse(heroVideoFromAsset(asset));
  if (!parsed.success) {
    throw new AppError('This library video cannot be played on a landing page', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return parsed.data;
}

/**
 * Prepares a course landing page update: checks any stored `metadata.heroVideo` belongs to the course's
 * organization, and turns a `heroVideo` link or library id into the stored `metadata.heroVideo`.
 * @throws AppError 404 when the course does not exist, 400 when a video is not in its organization.
 */
export async function resolveCourseLandingPageHeroVideo(
  courseId: string,
  payload: TCourseLandingPageUpdate
): Promise<TCourseLandingPageUpdate> {
  const { heroVideo: heroVideoInput, ...rest } = payload;
  const storedVideo = rest.metadata?.heroVideo;
  if (heroVideoInput === undefined && !storedVideo?.assetId) return rest;

  const orgId = await getOrgIdByCourseId(courseId);
  if (!orgId) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  if (heroVideoInput === undefined) {
    await assertHeroVideoInOrg(storedVideo, orgId);

    return rest;
  }

  const heroVideo = await buildHeroVideoFromInput(heroVideoInput, orgId);

  return { ...rest, metadata: { ...rest.metadata, heroVideo } };
}

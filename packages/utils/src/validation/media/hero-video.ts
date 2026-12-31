import * as z from 'zod';

import { ZVideoBlockData } from '../block/definitions/video';
import { isValidVimeoUrl } from '../../functions/vimeo';
import { isValidYoutubeUrl } from '../../functions/youtube';

/**
 * The video stored for a landing page hero. It is the shape a lesson video block stores, so the
 * dashboard fills it from the same add-video modal lessons use.
 */
export const ZHeroVideo = ZVideoBlockData;
export type THeroVideo = z.infer<typeof ZHeroVideo>;

export const HERO_VIDEO_TYPES = ['youtube', 'vimeo', 'generic', 'upload', 'google_drive'] as const;

/** What a visitor's player needs to play a hero video, with any signing already done. */
export const ZPublicHeroVideo = z.object({
  type: z.enum(HERO_VIDEO_TYPES),
  url: z.string(),
  hls: z.boolean(),
  thumbnailUrl: z.string().nullable(),
  title: z.string().nullable()
});
export type TPublicHeroVideo = z.infer<typeof ZPublicHeroVideo>;

/**
 * The hero video a public API caller sets: a YouTube, Vimeo or other http(s) link, or the id of a video
 * in the organization's media library. `null` removes the video.
 */
export const ZHeroVideoInput = z
  .union([
    z
      .object({
        url: z.url({ protocol: /^https?$/ }).max(2048)
      })
      .strict(),
    z.object({ assetId: z.uuid() }).strict()
  ])
  .nullable();
export type THeroVideoInput = z.infer<typeof ZHeroVideoInput>;

/** How the public API describes a stored hero video. */
export const ZPublicApiHeroVideo = z
  .object({
    type: z.enum(HERO_VIDEO_TYPES),
    url: z.string().nullable(),
    assetId: z.string().nullable(),
    title: z.string().nullable(),
    thumbnailUrl: z.string().nullable()
  })
  .nullable();
export type TPublicApiHeroVideo = z.infer<typeof ZPublicApiHeroVideo>;

/**
 * The public API view of a stored hero video. An uploaded video reports its asset id, not its storage path.
 */
export function toPublicApiHeroVideo(video: THeroVideo | null | undefined): TPublicApiHeroVideo {
  if (!video) return null;

  const title = video.metadata?.title ?? video.fileName ?? null;
  const thumbnailUrl = video.metadata?.thumbnailUrl ?? null;

  return {
    type: video.type,
    url: video.type === 'upload' ? null : video.link,
    assetId: video.assetId ?? null,
    title,
    thumbnailUrl
  };
}

/**
 * A course's hero video: `metadata.heroVideo`, or the YouTube or Vimeo link older courses kept in
 * `metadata.videoUrl` before uploads were supported. An explicit `heroVideo: null` means none.
 */
export function getCourseHeroVideo(
  metadata: { heroVideo?: THeroVideo | null; videoUrl?: string | null } | null | undefined
): THeroVideo | null {
  if (metadata?.heroVideo !== undefined) return metadata.heroVideo;

  const legacyUrl = metadata?.videoUrl?.trim();
  if (!legacyUrl) return null;

  if (isValidYoutubeUrl(legacyUrl)) return { type: 'youtube', link: legacyUrl };
  if (isValidVimeoUrl(legacyUrl)) return { type: 'vimeo', link: legacyUrl };

  return null;
}

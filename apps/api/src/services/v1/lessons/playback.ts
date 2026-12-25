import { signHlsPlaybackUrl } from '@cio/core/services/assets/assets';
import type { LessonBlock } from '@cio/core/services/block/block-view';
import { listBlockMedia, withBlockMedia } from '@cio/utils/validation/block';

type VideoItem = { assetId?: string; link?: string; metadata?: object };
type WithPlayback<T> = T & { playbackUrl?: string; playbackUrlExpiresAt?: string };

function isHlsVideo(video: VideoItem): video is VideoItem & { assetId: string } {
  return typeof video.assetId === 'string' && (video.metadata as { hls?: boolean } | undefined)?.hls === true;
}

/**
 * The manifest's path under its asset, read from the `/hls/<manifestKey>` link the lesson already carries.
 */
function manifestPathOf(video: VideoItem & { assetId: string }): string | undefined {
  const prefix = `/hls/${video.assetId}/`;

  return video.link?.startsWith(prefix) ? video.link.slice(prefix.length) : undefined;
}

/**
 * Adds `playbackUrl` and `playbackUrlExpiresAt` to a video encoded as HLS; other videos pass through.
 * The URL carries its own signed token, so a player can load it without cookies or an API key.
 */
export async function withPlaybackUrl<T extends VideoItem>(video: T): Promise<WithPlayback<T>> {
  if (!isHlsVideo(video)) return video;

  const { url, expiresAt } = await signHlsPlaybackUrl(video.assetId, manifestPathOf(video));

  return { ...video, playbackUrl: url, playbackUrlExpiresAt: expiresAt };
}

/**
 * Applies {@link withPlaybackUrl} to every video a block plays, including videos kept inside a tabs block.
 */
export async function withBlockPlaybackUrls(block: LessonBlock): Promise<LessonBlock> {
  const items = listBlockMedia(block.type, block.data);
  if (!items.some((item) => item.media === 'video')) return block;

  const signed = await Promise.all(
    items.map((item) =>
      item.media === 'video' ? withPlaybackUrl(item.data as VideoItem & Record<string, unknown>) : item.data
    )
  );

  return { ...block, data: withBlockMedia(block.type, block.data, signed) };
}

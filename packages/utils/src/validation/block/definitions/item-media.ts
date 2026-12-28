import * as z from 'zod';

import { isAgentImageUrl, ZAgentImageUrl, ZAgentKeepImage, type TBlockMediaItem } from '../definition';
import { IMAGE_BLOCK_FITS, ZImageBlockData, type TImageBlockData } from './image';
import { toPublicVideoData, ZVideoBlockData, type TVideoBlockData } from './video';

/** The one image or video an item inside a block shows, such as a tab's or an accordion item's. */
export const ZBlockItemMedia = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('image'), data: ZImageBlockData }),
  z.object({ kind: z.literal('video'), data: ZVideoBlockData })
]);
export type TBlockItemMedia = z.infer<typeof ZBlockItemMedia>;

interface ItemWithMedia {
  media?: TBlockItemMedia;
}

type ItemWithVideo<TItem extends ItemWithMedia> = TItem & { media: { kind: 'video'; data: TVideoBlockData } };

/** The image fields the assistant writes on an item. It cannot pick videos. */
export const agentItemImageFields = {
  image: z
    .object({
      url: ZAgentImageUrl,
      alt: z.string().max(300).optional(),
      fit: z
        .enum(IMAGE_BLOCK_FITS)
        .optional()
        .describe(
          "Same as an image block. Leave it out to keep this item's current image fit, even with a new url, or cover if the item had no image."
        )
    })
    .optional()
    .describe('The image the item shows. Leave it and keepImage out for no image.'),
  keepImage: ZAgentKeepImage
};

const ZAgentItemImage = z.object(agentItemImageFields);
type TAgentItemImage = z.infer<typeof ZAgentItemImage>;

/** What a caller sends for an item's media. Only the public API sends `video`, already resolved to stored data. */
type TItemMediaInput = TAgentItemImage & { video?: TVideoBlockData | null };

/**
 * The assistant's view of an item's media: an https image as it is, any other image as `keepImage`, and a
 * video as `hasVideo`.
 */
export function toAgentItemMedia(media: TBlockItemMedia | undefined) {
  if (!media) return {};
  if (media.kind === 'video') return { hasVideo: true as const };
  if (!isAgentImageUrl(media.data.url)) return { keepImage: true as const };

  const image = {
    url: media.data.url,
    ...(media.data.alt ? { alt: media.data.alt } : {}),
    ...(media.data.fit ? { fit: media.data.fit } : {})
  };

  return { image };
}

/**
 * Builds an item's media from the caller's input. An image or video it sends replaces what the item showed.
 * `keepImage` keeps the item's image. A video the item already had stays unless `video` is null, because the
 * assistant cannot pick videos.
 */
export function fromAgentItemMedia(
  input: TItemMediaInput,
  previousMedia: TBlockItemMedia | undefined
): { media?: TBlockItemMedia } {
  if (input.image) {
    const previousImage: Partial<TImageBlockData> = previousMedia?.kind === 'image' ? previousMedia.data : {};
    const fit = input.image.fit ?? previousImage.fit;
    const data = {
      url: input.image.url,
      ...(input.image.alt ? { alt: input.image.alt } : {}),
      ...(fit ? { fit } : {})
    };

    return { media: { kind: 'image', data } };
  }

  if (input.video) return { media: { kind: 'video', data: input.video } };

  const keepsVideo = previousMedia?.kind === 'video' && input.video !== null;
  const keepsImage = previousMedia?.kind === 'image' && input.keepImage;

  return keepsVideo || keepsImage ? { media: previousMedia } : {};
}

function hasVideo<TItem extends ItemWithMedia>(item: TItem): item is ItemWithVideo<TItem> {
  return item.media?.kind === 'video';
}

/** Lists the videos of a block's items in item order, for `embeddedMedia.read`. */
export function readItemVideos(items: ItemWithMedia[]): TBlockMediaItem[] {
  return items.filter(hasVideo).map((item) => ({ media: 'video' as const, data: item.media.data }));
}

/** Puts videos back in the order {@link readItemVideos} listed them, for `embeddedMedia.write`. */
export function writeItemVideos<TItem extends ItemWithMedia>(
  items: TItem[],
  videos: Record<string, unknown>[]
): TItem[] {
  let next = 0;

  return items.map((item) => {
    if (!hasVideo(item)) return item;

    const video = videos[next] as TVideoBlockData | undefined;
    next += 1;

    return video ? { ...item, media: { kind: 'video' as const, data: video } } : item;
  });
}

/** Projects each item's video for an anonymous public-course viewer. */
export function toPublicItems<TItem extends ItemWithMedia>(items: TItem[]): TItem[] {
  return items.map((item) =>
    hasVideo(item) ? { ...item, media: { kind: 'video' as const, data: toPublicVideoData(item.media.data) } } : item
  );
}

import type { TBlockItemMedia } from '@cio/utils/validation/block';

/**
 * Sets the one image or video an item shows, replacing what it had; null clears it.
 */
export function setItemMedia<TItem extends { id: string; media?: TBlockItemMedia }>(
  items: TItem[],
  itemId: string,
  media: TBlockItemMedia | null
): TItem[] {
  return items.map((item) => {
    if (item.id !== itemId) return item;

    const next = { ...item };
    delete next.media;

    return media ? { ...next, media } : next;
  });
}

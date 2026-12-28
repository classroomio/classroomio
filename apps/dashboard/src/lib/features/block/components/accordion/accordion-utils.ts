import {
  ACCORDION_MAX_ITEMS,
  ACCORDION_MIN_ITEMS,
  type TAccordionBlockData,
  type TBlockItemMedia
} from '@cio/utils/validation/block';
import { setItemMedia } from '../item-media/item-media-utils';

export interface AccordionItemCopy {
  title: string;
  body: string;
}

export function createAccordionItemId(): string {
  return crypto.randomUUID();
}

/**
 * The accordion a menu click inserts, one item per example.
 */
export function createExampleAccordion(copy: AccordionItemCopy[]): TAccordionBlockData {
  const items = copy.map((example) => ({ id: createAccordionItemId(), title: example.title, body: example.body }));

  return { items };
}

export function setAccordionItemTitle(data: TAccordionBlockData, itemId: string, title: string): TAccordionBlockData {
  const items = data.items.map((item) => (item.id === itemId ? { ...item, title } : item));

  return { ...data, items };
}

export function setAccordionItemBody(data: TAccordionBlockData, itemId: string, body: string): TAccordionBlockData {
  const items = data.items.map((item) => (item.id === itemId ? { ...item, body } : item));

  return { ...data, items };
}

export function setAccordionItemMedia(
  data: TAccordionBlockData,
  itemId: string,
  media: TBlockItemMedia | null
): TAccordionBlockData {
  return { ...data, items: setItemMedia(data.items, itemId, media) };
}

/**
 * Appends an item with no text. The block is returned unchanged once it holds the maximum.
 */
export function addAccordionItem(data: TAccordionBlockData, title: string): TAccordionBlockData {
  if (data.items.length >= ACCORDION_MAX_ITEMS) return data;

  const item = { id: createAccordionItemId(), title, body: '' };

  return { ...data, items: [...data.items, item] };
}

/**
 * Removes one item with its image or video. The block is returned unchanged when it is already at the minimum.
 */
export function removeAccordionItem(data: TAccordionBlockData, itemId: string): TAccordionBlockData {
  if (data.items.length <= ACCORDION_MIN_ITEMS) return data;

  const items = data.items.filter((item) => item.id !== itemId);

  return { ...data, items };
}

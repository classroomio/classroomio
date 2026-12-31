import * as z from 'zod';

import { defineBlock, ZBlockItemId } from '../definition';
import {
  agentItemImageFields,
  fromAgentItemMedia,
  readItemVideos,
  toAgentItemMedia,
  toPublicItems,
  writeItemVideos,
  ZBlockItemMedia
} from './item-media';

export const ACCORDION_MIN_ITEMS = 1;
export const ACCORDION_MAX_ITEMS = 20;
export const ACCORDION_TITLE_MAX_LENGTH = 200;
export const ACCORDION_BODY_MAX_LENGTH = 2000;

const accordionItemFields = {
  id: ZBlockItemId,
  title: z.string().max(ACCORDION_TITLE_MAX_LENGTH),
  body: z.string().max(ACCORDION_BODY_MAX_LENGTH)
};

export const ZAccordionItem = z.object({ ...accordionItemFields, media: ZBlockItemMedia.optional() });
export type TAccordionItem = z.infer<typeof ZAccordionItem>;

function hasUniqueItemIds(data: { items: { id: string }[] }): boolean {
  return new Set(data.items.map((item) => item.id)).size === data.items.length;
}

const uniqueItemIdsIssue = { message: 'Item ids must be unique', path: ['items'] };

export const ZAccordionBlockData = z
  .object({ items: z.array(ZAccordionItem).min(ACCORDION_MIN_ITEMS).max(ACCORDION_MAX_ITEMS) })
  .refine(hasUniqueItemIds, uniqueItemIdsIssue);
export type TAccordionBlockData = z.infer<typeof ZAccordionBlockData>;

const ZAccordionAgentItem = z.object({
  ...accordionItemFields,
  title: accordionItemFields.title.describe('The heading students select to open the item, such as a question.'),
  body: accordionItemFields.body.describe('Plain text shown when the item is open.'),
  ...agentItemImageFields
});

export const ZAccordionAgentInput = z
  .object({ items: z.array(ZAccordionAgentItem).min(ACCORDION_MIN_ITEMS).max(ACCORDION_MAX_ITEMS) })
  .refine(hasUniqueItemIds, uniqueItemIdsIssue);
export type TAccordionAgentInput = z.infer<typeof ZAccordionAgentInput>;

function toAgentItem({ media, ...item }: TAccordionItem) {
  return { ...item, ...toAgentItemMedia(media) };
}

function fromAgentItem(
  input: TAccordionAgentInput['items'][number],
  previous: TAccordionItem | undefined
): TAccordionItem {
  return { id: input.id, title: input.title, body: input.body, ...fromAgentItemMedia(input, previous?.media) };
}

export const accordionBlock = defineBlock({
  key: 'accordion',
  dataSchema: ZAccordionBlockData,
  localizedContent: false,
  media: null,
  embeddedMedia: {
    itemsKey: 'items',
    read: (data) => readItemVideos(data.items),
    write: (data, items) => ({ ...data, items: writeItemVideos(data.items, items) })
  },
  toPublicData: (data) => ({ ...data, items: toPublicItems(data.items) }),
  agentEditableFields: [],
  agent: {
    purpose:
      'A stack of titled items students expand and collapse, each with text and optionally one image, for FAQs, definitions or optional detail. An item with hasVideo keeps its video; you cannot add or change videos.',
    inputSchema: ZAccordionAgentInput,
    toInput: (data) => ({ items: data.items.map(toAgentItem) }),
    fromInput: (input, previous) => {
      const items = input.items.map((item) => {
        const previousItem = previous?.items.find((candidate) => candidate.id === item.id);

        return fromAgentItem(item, previousItem);
      });

      return { items };
    }
  }
});

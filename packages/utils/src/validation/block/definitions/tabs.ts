import * as z from 'zod';

import { defineBlock } from '../definition';
import {
  agentItemImageFields,
  fromAgentItemMedia,
  readItemVideos,
  toAgentItemMedia,
  toPublicItems,
  writeItemVideos,
  ZBlockItemMedia
} from './item-media';

export const TABS_ALIGNMENTS = ['left', 'center', 'right'] as const;
export const TABS_MIN_TABS = 1;
export const TABS_MAX_TABS = 10;
export const TAB_NAME_MAX_LENGTH = 60;
export const TAB_NOTE_MAX_LENGTH = 500;
export const TAB_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export const ZTabsAlignment = z.enum(TABS_ALIGNMENTS);
export type TTabsAlignment = z.infer<typeof ZTabsAlignment>;

export const ZTab = z.object({
  id: z.string().regex(TAB_ID_PATTERN),
  name: z.string().max(TAB_NAME_MAX_LENGTH),
  note: z.string().max(TAB_NOTE_MAX_LENGTH),
  media: ZBlockItemMedia.optional()
});
export type TTab = z.infer<typeof ZTab>;

export const ZTabsBlockData = z
  .object({
    align: ZTabsAlignment,
    tabs: z.array(ZTab).min(TABS_MIN_TABS).max(TABS_MAX_TABS)
  })
  .refine((data) => new Set(data.tabs.map((tab) => tab.id)).size === data.tabs.length, {
    message: 'Tab ids must be unique',
    path: ['tabs']
  });
export type TTabsBlockData = z.infer<typeof ZTabsBlockData>;

export const ZTabsAgentInput = z
  .object({
    align: ZTabsAlignment,
    tabs: z
      .array(
        z.object({
          id: z
            .string()
            .regex(TAB_ID_PATTERN)
            .describe('Short id, unique within this block, such as "a". Keep the ids you read when editing.'),
          name: z.string().max(TAB_NAME_MAX_LENGTH),
          note: z.string().max(TAB_NOTE_MAX_LENGTH).describe('Plain text shown under the tab name.'),
          ...agentItemImageFields
        })
      )
      .min(TABS_MIN_TABS)
      .max(TABS_MAX_TABS)
  })
  .refine((data) => new Set(data.tabs.map((tab) => tab.id)).size === data.tabs.length, {
    message: 'Tab ids must be unique',
    path: ['tabs']
  });
export type TTabsAgentInput = z.infer<typeof ZTabsAgentInput>;

function toAgentTab({ media, ...tab }: TTab) {
  return { ...tab, ...toAgentItemMedia(media) };
}

function fromAgentTab(input: TTabsAgentInput['tabs'][number], previous: TTab | undefined): TTab {
  return { id: input.id, name: input.name, note: input.note, ...fromAgentItemMedia(input, previous?.media) };
}

export const tabsBlock = defineBlock({
  key: 'tabs',
  dataSchema: ZTabsBlockData,
  localizedContent: false,
  media: null,
  embeddedMedia: {
    itemsKey: 'tabs',
    read: (data) => readItemVideos(data.tabs),
    write: (data, items) => ({ ...data, tabs: writeItemVideos(data.tabs, items) })
  },
  toPublicData: (data) => ({ ...data, tabs: toPublicItems(data.tabs) }),
  agentEditableFields: [],
  agent: {
    purpose:
      'Tabs students switch between, each with a short note and optionally one image, for comparing options or splitting a topic into parts. A tab with hasVideo keeps its video; you cannot add or change videos.',
    inputSchema: ZTabsAgentInput,
    toInput: (data) => ({ align: data.align, tabs: data.tabs.map(toAgentTab) }),
    fromInput: (input, previous) => ({
      align: input.align,
      tabs: input.tabs.map((tab) =>
        fromAgentTab(
          tab,
          previous?.tabs.find((candidate) => candidate.id === tab.id)
        )
      )
    })
  }
});

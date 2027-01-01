import * as z from 'zod';

import {
  ACCORDION_MAX_ITEMS,
  ACCORDION_MIN_ITEMS,
  BLOCK_TYPES,
  HTML_BLOCK_MAX_HEIGHT,
  HTML_BLOCK_MAX_WIDTH,
  HTML_BLOCK_MIN_HEIGHT,
  HTML_BLOCK_MIN_WIDTH,
  HTML_BLOCK_NAME_MAX_LENGTH,
  TABS_MAX_TABS,
  TABS_MIN_TABS,
  ZAccordionAgentInput,
  ZAccordionBlockData,
  ZAccordionItem,
  ZBlockLocale,
  ZChartBlockData,
  ZDocumentBlockData,
  ZFlashcardsBlockData,
  ZHtmlBlockData,
  ZImageBlockData,
  ZMultipleChoiceAgentInput,
  ZMultipleChoiceBlockData,
  ZProcessAgentInput,
  ZProcessBlockData,
  ZSlidesBlockData,
  ZTab,
  ZTabsAgentInput,
  ZTabsBlockData,
  ZVideoBlockData,
  type TBlockType
} from '../block';
import { ZPublicApiCourseLessonParam } from './course-lesson';
import { ZPublicApiLessonVideo } from './lesson';

export const ZPublicApiLessonBlockParam = ZPublicApiCourseLessonParam.extend({
  blockId: z.string().uuid()
});
export type TPublicApiLessonBlockParam = z.infer<typeof ZPublicApiLessonBlockParam>;

export const ZPublicApiLessonBlockLocaleParam = ZPublicApiLessonBlockParam.extend({
  locale: ZBlockLocale
});
export type TPublicApiLessonBlockLocaleParam = z.infer<typeof ZPublicApiLessonBlockLocaleParam>;

export const ZPublicApiLessonPlacementParam = ZPublicApiCourseLessonParam.extend({
  placementId: z.string().uuid()
});
export type TPublicApiLessonPlacementParam = z.infer<typeof ZPublicApiLessonPlacementParam>;

const placementAnchor = {
  beforePlacementId: z
    .string()
    .uuid()
    .optional()
    .describe('Insert before this placement. Omit both anchors to append at the end of the lesson.'),
  afterPlacementId: z
    .string()
    .uuid()
    .optional()
    .describe('Insert after this placement. Not allowed with beforePlacementId.')
};

const placementSettings = {
  required: z
    .boolean()
    .optional()
    .describe(
      'For an uploaded video block: learners must watch it to complete a video_watch lesson. Applies to this lesson only.'
    ),
  watchThreshold: z
    .number()
    .int()
    .min(1)
    .max(100)
    .nullable()
    .optional()
    .describe('Percent of the video that counts as watched in this lesson; null uses the lesson default.')
};

const ZPublicApiImageBlockData = ZImageBlockData.extend({
  url: z.url({ protocol: /^https?$/ }).describe('Public http(s) URL of the image.')
});

const ZPublicApiDocumentBlockSource = z.object({
  assetId: z.string().uuid().describe('A document reserved with POST /assets/documents, after its file was uploaded.')
});

const ZPublicApiHtmlPage = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(HTML_BLOCK_NAME_MAX_LENGTH)
      .optional()
      .describe('File name shown above the page, such as quiz.html. With assetId it renames the library page.'),
    html: z
      .string()
      .min(1)
      .optional()
      .describe(
        'A complete self-contained HTML document of up to 2 MB. It runs sandboxed: scripts only inline or from ClassroomIO, styles only inline or from Google Fonts.'
      ),
    assetId: z
      .string()
      .uuid()
      .optional()
      .describe('An HTML page already in the media library, to reuse instead of sending html.'),
    width: z
      .number()
      .int()
      .min(HTML_BLOCK_MIN_WIDTH)
      .max(HTML_BLOCK_MAX_WIDTH)
      .optional()
      .describe('Width as a percent of the lesson column; full width when unset.'),
    height: z
      .number()
      .int()
      .min(HTML_BLOCK_MIN_HEIGHT)
      .max(HTML_BLOCK_MAX_HEIGHT)
      .optional()
      .describe('Height in pixels; a default height when unset.'),
    immediateInteraction: z
      .boolean()
      .optional()
      .describe(
        'When true, students can use the page right away without selecting Interact first. Defaults to off; an update without it keeps the current value.'
      )
  })
  .refine((page) => (page.assetId ? page.html === undefined : page.html !== undefined && page.name !== undefined), {
    message: 'Send html with a name, or the assetId of a library page, not both'
  });
export type TPublicApiHtmlPage = z.infer<typeof ZPublicApiHtmlPage>;

const itemVideoField = {
  video: ZPublicApiLessonVideo.nullable()
    .optional()
    .describe(
      "Not allowed with image or keepImage. Omit it to keep this item's video, unless you send an image; null removes it."
    )
};

function hasOneMediaSource(item: { image?: unknown; keepImage?: boolean; video?: unknown }): boolean {
  return !item.video || (!item.image && !item.keepImage);
}

const oneMediaSourceIssue = { message: 'Send an image or a video for an item, not both', path: ['video'] };

const ZPublicApiTab = ZTabsAgentInput.shape.tabs.element
  .extend(itemVideoField)
  .refine(hasOneMediaSource, oneMediaSourceIssue);

const ZPublicApiTabsInput = ZTabsAgentInput.safeExtend({
  tabs: z.array(ZPublicApiTab).min(TABS_MIN_TABS).max(TABS_MAX_TABS)
});

const ZPublicApiAccordionItem = ZAccordionAgentInput.shape.items.element
  .extend(itemVideoField)
  .refine(hasOneMediaSource, oneMediaSourceIssue);

const ZPublicApiAccordionInput = ZAccordionAgentInput.safeExtend({
  items: z.array(ZPublicApiAccordionItem).min(ACCORDION_MIN_ITEMS).max(ACCORDION_MAX_ITEMS)
});

const authoredBlockSource = {
  chart: ZChartBlockData.describe('The chart title, chart type and data points.'),
  flashcards: ZFlashcardsBlockData.describe('The cards.'),
  tabs: ZPublicApiTabsInput.describe(
    'How the tab row is aligned, and the tabs with their names, notes, and images or videos.'
  ),
  accordion: ZPublicApiAccordionInput.describe('The items with their titles, text, and images or videos, in order.'),
  multiple_choice: ZMultipleChoiceAgentInput.describe('The question, its options and the id of the correct one.'),
  process: ZProcessAgentInput.describe('The ordered steps of the process.')
};

/** Block types whose whole content the caller writes, under a key named after the type. */
export const PUBLIC_API_AUTHORED_BLOCK_TYPES = [
  'chart',
  'flashcards',
  'tabs',
  'accordion',
  'multiple_choice',
  'process'
] as const;
export type TPublicApiAuthoredBlockType = (typeof PUBLIC_API_AUTHORED_BLOCK_TYPES)[number];

export const ZPublicApiCreateLessonBlock = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('note'),
    content: z.string().optional().describe('Note HTML; sanitized on save.'),
    locale: ZBlockLocale.optional().describe('Language of content; defaults to en.'),
    ...placementAnchor
  }),
  z.object({
    type: z.literal('video'),
    video: ZPublicApiLessonVideo,
    ...placementAnchor,
    ...placementSettings
  }),
  z.object({
    type: z.literal('slides'),
    slides: ZSlidesBlockData.describe('A supported slide embed URL and its platform.'),
    ...placementAnchor
  }),
  z.object({
    type: z.literal('image'),
    image: ZPublicApiImageBlockData.describe('The image URL, optional alt text and how it fits the frame.'),
    ...placementAnchor
  }),
  z.object({
    type: z.literal('document'),
    document: ZPublicApiDocumentBlockSource,
    ...placementAnchor
  }),
  z.object({
    type: z.literal('html'),
    html: ZPublicApiHtmlPage.describe('The page to embed.'),
    ...placementAnchor
  }),
  z.object({ type: z.literal('chart'), chart: authoredBlockSource.chart, ...placementAnchor }),
  z.object({ type: z.literal('flashcards'), flashcards: authoredBlockSource.flashcards, ...placementAnchor }),
  z.object({ type: z.literal('tabs'), tabs: authoredBlockSource.tabs, ...placementAnchor }),
  z.object({ type: z.literal('accordion'), accordion: authoredBlockSource.accordion, ...placementAnchor }),
  z.object({
    type: z.literal('multiple_choice'),
    multiple_choice: authoredBlockSource.multiple_choice,
    ...placementAnchor
  }),
  z.object({ type: z.literal('process'), process: authoredBlockSource.process, ...placementAnchor })
]);
export type TPublicApiCreateLessonBlock = z.infer<typeof ZPublicApiCreateLessonBlock>;

export const ZPublicApiAttachLessonBlock = z.object({
  blockId: z.string().uuid().describe('A block already used elsewhere in the organization.'),
  ...placementAnchor,
  ...placementSettings
});
export type TPublicApiAttachLessonBlock = z.infer<typeof ZPublicApiAttachLessonBlock>;

export const ZPublicApiUpdateLessonBlock = z
  .object({
    expectedVersion: z.number().int().min(1).describe('The block version you last read; a stale value returns 409.'),
    video: ZPublicApiLessonVideo.optional().describe('New video source, for a video block.'),
    slides: ZSlidesBlockData.optional().describe('New slide embed, for a slides block.'),
    image: ZPublicApiImageBlockData.optional().describe('New image, for an image block.'),
    document: ZPublicApiDocumentBlockSource.optional().describe('New document, for a document block.'),
    html: ZPublicApiHtmlPage.optional().describe(
      'New page, for an HTML block; replaces the page and keeps its width, height and immediateInteraction unless set.'
    ),
    chart: authoredBlockSource.chart.optional().describe('New content, for a chart block.'),
    flashcards: authoredBlockSource.flashcards.optional().describe('New cards, for a flashcards block.'),
    tabs: authoredBlockSource.tabs.optional().describe('New tabs, for a tabs block.'),
    accordion: authoredBlockSource.accordion.optional().describe('New items, for an accordion block.'),
    multiple_choice: authoredBlockSource.multiple_choice
      .optional()
      .describe('New question, for a multiple_choice block.'),
    process: authoredBlockSource.process.optional().describe('New steps, for a process block.')
  })
  .describe('Updates a block everywhere it is used. Notes are saved per language with the locale endpoint.');
export type TPublicApiUpdateLessonBlock = z.infer<typeof ZPublicApiUpdateLessonBlock>;

export const ZPublicApiSetLessonBlockLocale = z.object({
  content: z.string().describe('Note HTML; sanitized on save.'),
  expectedVersion: z.number().int().min(1).describe('The block version you last read; a stale value returns 409.')
});
export type TPublicApiSetLessonBlockLocale = z.infer<typeof ZPublicApiSetLessonBlockLocale>;

export const ZPublicApiUpdateLessonPlacement = z.object(placementSettings);
export type TPublicApiUpdateLessonPlacement = z.infer<typeof ZPublicApiUpdateLessonPlacement>;

export const ZPublicApiMoveLessonPlacement = z.object({
  beforePlacementId: placementAnchor.beforePlacementId,
  afterPlacementId: placementAnchor.afterPlacementId
});
export type TPublicApiMoveLessonPlacement = z.infer<typeof ZPublicApiMoveLessonPlacement>;

export const ZPublicApiDuplicateLessonBlock = z.object({
  replacePlacementId: z
    .string()
    .uuid()
    .optional()
    .describe('Make this lesson use the copy instead of the shared block, leaving other lessons on the original.')
});
export type TPublicApiDuplicateLessonBlock = z.infer<typeof ZPublicApiDuplicateLessonBlock>;

const blockPlaybackFields = {
  playbackUrl: z
    .string()
    .optional()
    .describe(
      'Signed HLS manifest for an uploaded video that finished encoding. Only read endpoints return it, and it stops working after 4 hours.'
    ),
  playbackUrlExpiresAt: z.string().optional().describe('When `playbackUrl` stops working.')
};

const ZItemMediaResponse = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('image'), data: ZImageBlockData }),
  z.object({ kind: z.literal('video'), data: ZVideoBlockData.safeExtend(blockPlaybackFields) })
]);

const ZTabsResponseData = ZTabsBlockData.safeExtend({
  tabs: z.array(ZTab.extend({ media: ZItemMediaResponse.optional() }))
});

const ZAccordionResponseData = ZAccordionBlockData.safeExtend({
  items: z.array(ZAccordionItem.extend({ media: ZItemMediaResponse.optional() }))
});

export const lessonBlockResponseData = {
  note: z
    .object({ contents: z.record(z.string(), z.string().nullable()).describe("The note's HTML by locale") })
    .strict(),
  video: ZVideoBlockData.omit({ key: true }).safeExtend(blockPlaybackFields),
  slides: ZSlidesBlockData,
  document: ZDocumentBlockData.omit({ key: true }),
  image: ZImageBlockData,
  chart: ZChartBlockData,
  flashcards: ZFlashcardsBlockData,
  tabs: ZTabsResponseData,
  accordion: ZAccordionResponseData,
  multiple_choice: ZMultipleChoiceBlockData,
  process: ZProcessBlockData,
  html: ZHtmlBlockData.safeExtend({
    url: z.string().optional().describe('Signed URL of the page source.')
  }),
  // Lesson video is a paid third-party capability, so it is never returned over the public API.
  lesson_video: z.object({
    language: z.string().describe('The language of the lesson video, for completeness.'),
    assetId: z.uuid().optional().describe("The media library video the block shows, when it is not the lesson's own.")
  })
} satisfies Record<TBlockType, z.ZodType>;

const [firstBlockDataSchema, ...otherBlockDataSchemas] = BLOCK_TYPES.map((type) => lessonBlockResponseData[type]);

export const ZPublicApiLessonBlockResponse = z.object({
  id: z.string().uuid().describe('Block id; shared by every lesson that reuses the block'),
  placementId: z.string().uuid().describe('This lesson’s use of the block'),
  lessonId: z.string().uuid(),
  type: z.enum(BLOCK_TYPES).describe('The block type; it decides the fields in `data`.'),
  position: z.string().describe('Sort key; blocks are returned in order'),
  required: z.boolean(),
  watchThreshold: z.number().nullable(),
  version: z.number(),
  schemaVersion: z.number().describe('Version of the stored data shape, for changes to a block type over time'),
  data: z
    .union([firstBlockDataSchema, ...otherBlockDataSchemas])
    .describe('The content of its type: the fields of the matching LessonBlock…Data schema. Empty for a note.'),
  contents: z
    .record(z.string(), z.string().nullable())
    .describe("Deprecated: a note's HTML by locale. Read it from `data.contents` instead."),
  usageCount: z.number().describe('How many lessons use this block'),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type TPublicApiLessonBlockResponse = z.infer<typeof ZPublicApiLessonBlockResponse>;

export const ZPublicApiHtmlPageResponse = z.object({
  name: z.string().describe('File name shown above the page'),
  html: z.string().describe('The page source')
});

export const ZPublicApiLessonBlockRemovedResponse = z.object({
  blockId: z.string().uuid(),
  blockDeleted: z.boolean().describe('False when other lessons still use the block')
});

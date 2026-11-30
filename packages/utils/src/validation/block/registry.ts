import type * as z from 'zod';

import type { BlockAgentAuthoring, TBlockMediaItem, TBlockMediaKind } from './definition';

import { chartBlock } from './definitions/chart';
import { documentBlock } from './definitions/document';
import { flashcardsBlock } from './definitions/flashcards';
import { htmlBlock } from './definitions/html';
import { imageBlock } from './definitions/image';
import { multipleChoiceBlock } from './definitions/multiple-choice';
import { noteBlock } from './definitions/note';
import { processBlock } from './definitions/process';
import { slidesBlock } from './definitions/slides';
import { tabsBlock } from './definitions/tabs';
import { videoBlock } from './definitions/video';

export const BLOCK_DEFINITIONS = {
  note: noteBlock,
  video: videoBlock,
  slides: slidesBlock,
  document: documentBlock,
  image: imageBlock,
  chart: chartBlock,
  flashcards: flashcardsBlock,
  tabs: tabsBlock,
  multiple_choice: multipleChoiceBlock,
  process: processBlock,
  html: htmlBlock
} as const;

export type TBlockType = keyof typeof BLOCK_DEFINITIONS;

export type TBlockDataByType = {
  [K in TBlockType]: z.infer<(typeof BLOCK_DEFINITIONS)[K]['dataSchema']>;
};

export const BLOCK_TYPES = Object.keys(BLOCK_DEFINITIONS) as [TBlockType, ...TBlockType[]];

export function isBlockType(value: string): value is TBlockType {
  return Object.prototype.hasOwnProperty.call(BLOCK_DEFINITIONS, value);
}

export function getBlockDefinition<T extends TBlockType>(type: T): (typeof BLOCK_DEFINITIONS)[T] {
  return BLOCK_DEFINITIONS[type];
}

export type TAgentBlockAuthoring = BlockAgentAuthoring<Record<string, unknown>, z.ZodType<Record<string, unknown>>>;

/** The block types the AI assistant can create and rewrite whole, in registry order. */
export const AGENT_AUTHORED_BLOCK_TYPES = BLOCK_TYPES.filter((type) => 'agent' in BLOCK_DEFINITIONS[type]);

/** The block types whose definition has an `agent` contract, so the AI assistant authors them. */
export type TAgentAuthoredBlockType = {
  [K in TBlockType]: (typeof BLOCK_DEFINITIONS)[K] extends { agent: object } ? K : never;
}[TBlockType];

/** A block's data as one single-answer question, for the course builder's answer-key check. */
export interface TBlockQuestion {
  prompt: string;
  options: Array<{ label: string; correct: boolean }>;
}

/** The agent input of a block type the AI assistant authors. */
type TAgentInputOf<K extends TBlockType> = (typeof BLOCK_DEFINITIONS)[K] extends {
  agent: { inputSchema: infer TSchema extends z.ZodType };
}
  ? z.infer<TSchema>
  : never;

interface TCourseBuilderCatalogueFields<TData, TInput> {
  via: 'catalogue';
  /** When the block helps a learner, as guidance for the course builder's writer, added to its `agent.purpose`. */
  rule?: string;
  /**
   * Set for a block that reinforces teaching instead of teaching (recall cards, a question): it comes after the
   * teaching it covers, repeats it rather than replacing Markdown, and none of its `prompts` (a card's front, a
   * question) repeats another in the lesson.
   */
  reinforces?: { prompts(data: TData): string[] };
  /**
   * For a block that teaches: the input with a screenshot shown on one item of the first array at the top of the
   * input (a step, a tab). The course builder attaches a source page's screenshot to the item that cites the text it
   * follows, and keeps it a separate image block when the result is not valid (an image that is not https).
   */
  withItemImage?(input: TInput, index: number, image: { url: string; alt: string }): TInput;
}

/**
 * How the course builder may use one block type:
 * - `native`: its own lesson blocks become this type at export (text and callouts a note, an image, a video).
 * - `catalogue`: the writer writes it through its `agent` contract, and the course is checked by `check`. `claims`
 *   checks its text against the pages it cites like lesson text. `question` checks it as a quiz question through
 *   `asQuestion` (blind solves against the cited pages) and drops it when its key fails; its text is not claimed.
 *   `figures` requires every number of its input to be written in the text it cites, then checks its text as claims.
 * - `none`: the builder never makes it, for `reason`.
 */
export type TCourseBuilderBlockPolicy<TData = Record<string, unknown>, TInput = Record<string, unknown>> =
  | { via: 'native' }
  | { via: 'none'; reason: string }
  | (TCourseBuilderCatalogueFields<TData, TInput> & { check: 'claims' | 'figures' })
  | (TCourseBuilderCatalogueFields<TData, TInput> & { check: 'question'; asQuestion(data: TData): TBlockQuestion });

/**
 * The course builder's policy for every block type. Adding a type to `BLOCK_DEFINITIONS` fails the typecheck until it
 * is classified here, and only a type with an `agent` contract can be `catalogue`.
 */
export const COURSE_BUILDER_BLOCKS = {
  note: { via: 'native' },
  image: { via: 'native' },
  video: { via: 'native' },
  process: {
    via: 'catalogue',
    check: 'claims',
    withItemImage: (input, index, image) => ({
      ...input,
      steps: input.steps.map((step, position) => (position === index ? { ...step, imageUrl: image.url } : step))
    })
  },
  tabs: {
    via: 'catalogue',
    check: 'claims',
    rule: 'Tabs help where a source sets parallel variants side by side, such as plans, platforms or roles: one tab each.',
    withItemImage: (input, index, image) => ({
      ...input,
      tabs: input.tabs.map((tab, position) =>
        position === index
          ? { ...tab, image: { url: image.url, ...(image.alt && { alt: image.alt.slice(0, 300) }) } }
          : tab
      )
    })
  },
  flashcards: {
    via: 'none',
    reason:
      'The writer never used it on the six eval sites, in the 30 Nov run or with recall guidance in blocks-3 (prd/course-builder/README.md §10.3).'
  },
  multiple_choice: {
    via: 'none',
    reason: [
      'It did not help in blocks-3: lessons with it won 2 and lost 2 against the same writer without it, the judges',
      'called two of its four questions trivial, and one broke the quiz option rules; the section checks already test',
      'each section with verified keys (prd/course-builder/README.md §10.3).'
    ].join(' ')
  },
  chart: {
    via: 'none',
    reason:
      'The writer never used it on the six eval sites in blocks-3: their documentation gives no numbers it compares (prd/course-builder/README.md §10.3).'
  },
  slides: { via: 'none', reason: 'It embeds a third-party deck the customer must own.' },
  document: {
    via: 'none',
    reason: "It needs a file uploaded into the organisation's storage; the builder cites the source file instead."
  },
  html: {
    via: 'none',
    reason:
      'It is a free-form page whose behaviour cannot be checked against sources, and the registry gives it no assistant contract.'
  }
} satisfies {
  [K in TBlockType]: K extends TAgentAuthoredBlockType
    ? TCourseBuilderBlockPolicy<TBlockDataByType[K], TAgentInputOf<K>>
    : Extract<TCourseBuilderBlockPolicy, { via: 'native' | 'none' }>;
};

/** The block types the course builder's own lesson blocks become at export. */
export type TCourseBuilderNativeBlockType = {
  [K in TBlockType]: (typeof COURSE_BUILDER_BLOCKS)[K] extends { via: 'native' } ? K : never;
}[TBlockType];

/**
 * How the AI assistant writes and reads blocks of `type`.
 * @returns null when the assistant cannot author that type.
 */
export function getBlockAgentAuthoring(type: string): TAgentBlockAuthoring | null {
  if (!isBlockType(type)) return null;

  const definition = BLOCK_DEFINITIONS[type] as { agent?: TAgentBlockAuthoring };

  return definition.agent ?? null;
}

export function blockHasLocalizedContent(type: string): boolean {
  return isBlockType(type) && BLOCK_DEFINITIONS[type].localizedContent;
}

/**
 * Validates `data` against the schema registered for `type`.
 * @returns the parsed data, or null when it is invalid.
 */
export function parseBlockData<T extends TBlockType>(type: T, data: unknown): TBlockDataByType[T] | null {
  const result = BLOCK_DEFINITIONS[type].dataSchema.safeParse(data);

  return result.success ? (result.data as TBlockDataByType[T]) : null;
}

/**
 * Every media item a block plays or links: its own data for a media type, plus media kept inside its
 * data, such as a tab's video. Data is read as it is (stored, signed or public), and a shape the reader
 * does not recognise yields no items instead of throwing.
 */
export function listBlockMedia(type: string, data: Record<string, unknown>): TBlockMediaItem[] {
  if (!isBlockType(type)) return [];

  const definition = BLOCK_DEFINITIONS[type] as {
    media: TBlockMediaKind | null;
    embeddedMedia?: { read: (value: unknown) => TBlockMediaItem[] };
  };
  if (definition.media) return [{ media: definition.media, data }];
  if (!definition.embeddedMedia) return [];

  try {
    return definition.embeddedMedia.read(data);
  } catch {
    return [];
  }
}

/**
 * Puts media items back into a block's data, in the order {@link listBlockMedia} listed them, e.g. after
 * signing their URLs.
 */
export function withBlockMedia(
  type: string,
  data: Record<string, unknown>,
  items: Record<string, unknown>[]
): Record<string, unknown> {
  if (!isBlockType(type) || items.length === 0) return data;

  const definition = BLOCK_DEFINITIONS[type] as {
    media: TBlockMediaKind | null;
    embeddedMedia?: { write: (value: unknown, media: Record<string, unknown>[]) => Record<string, unknown> };
  };
  if (definition.media) return items[0];
  if (!definition.embeddedMedia) return data;

  try {
    return definition.embeddedMedia.write(data, items);
  } catch {
    return data;
  }
}

/**
 * The asset a block references, when its type plays or links media.
 */
export function getBlockAssetId(type: string, data: Record<string, unknown>): string | null {
  if (!isBlockType(type) || !BLOCK_DEFINITIONS[type].media) return null;

  return typeof data.assetId === 'string' ? data.assetId : null;
}

/**
 * Projects stored block data for an anonymous public-course viewer. Rows backfilled from legacy
 * lesson columns were never validated, so the projection reads the stored data as it is.
 * @returns null when the type is not shown on public pages.
 */
export function toPublicBlockData(type: string, data: Record<string, unknown>): Record<string, unknown> | null {
  if (!isBlockType(type)) return null;

  const toPublicData = BLOCK_DEFINITIONS[type].toPublicData as ((value: unknown) => Record<string, unknown>) | null;

  return toPublicData ? toPublicData(data) : null;
}

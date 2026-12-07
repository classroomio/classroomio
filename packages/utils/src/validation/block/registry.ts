import type * as z from 'zod';

import type { BlockAgentAuthoring, TBlockMediaItem, TBlockMediaKind } from './definition';

import { chartBlock } from './definitions/chart';
import { documentBlock } from './definitions/document';
import { flashcardsBlock } from './definitions/flashcards';
import { htmlBlock, type THtmlTemplateId } from './definitions/html';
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

/** A single-answer question the course builder's quiz stage wrote for one lesson, with a verified key. */
export interface TBlockQuestion {
  prompt: string;
  options: Array<{ label: string; correct: boolean }>;
  /** Why the correct option is right, verified against the question's sources. */
  why: string;
}

/** A term a lesson introduces and its meaning as its sources state it, which the course builder's quiz stage verified. */
export interface TBlockTermPair {
  term: string;
  meaning: string;
}

/**
 * What the text a figures block cites shows of its numbers: the one unit form they share there (`%`, a currency sign, a
 * unit word, or '' when every number is bare), and the text itself.
 */
export interface TBlockFigures {
  unit: string;
  text: string;
}

/**
 * A column of numbers a source table or list gives for several labelled things, as the course builder reads it: the
 * heading it sits under, the headers of its label and value columns (empty for a list), the one unit form of its values
 * (`%`, a currency sign, a unit word, or '' when bare) and its rows in source order.
 */
export interface TBlockTable {
  caption: string;
  label: string;
  measure: string;
  unit: string;
  rows: Array<{ label: string; value: number }>;
}

/** The agent input of a block type the AI assistant authors. */
type TAgentInputOf<K extends TBlockType> = (typeof BLOCK_DEFINITIONS)[K] extends {
  agent: { inputSchema: infer TSchema extends z.ZodType };
}
  ? z.infer<TSchema>
  : never;

type TWriterAuthoredPolicy<TInput> = {
  via: 'catalogue';
  by: 'writer';
  /** When the block helps a learner, as guidance for the course builder's writer, added to its `agent.purpose`. */
  rule?: string;
  /**
   * For a block that teaches: the input with a screenshot shown on one item of the first array at the top of the
   * input (a step, a tab). The course builder attaches a source page's screenshot to the item that cites the text it
   * follows, and keeps it a separate image block when the result is not valid (an image that is not https).
   */
  withItemImage?(input: TInput, index: number, image: { url: string; alt: string }): TInput;
  /**
   * For a block that shows numbers: its input built from a column of numbers of a source block, or null when the
   * column does not suit it. The course builder then offers it to the writer ready made, so the writer only decides
   * where it helps and never types the numbers.
   */
  fromTable?(table: TBlockTable): TInput | null;
  /** For a block that states a procedure: its steps, which the course builder lists in a course's quick reference. */
  procedure?(input: TInput): Array<{ heading: string; body: string }>;
} & (
  | { check: 'claims' }
  | {
      check: 'figures';
      /** What else is wrong with the input given what its cited text shows of its numbers; empty when nothing is. */
      figures?(input: TInput, cited: TBlockFigures): string[];
    }
);

type TQuizAuthoredPolicy<TInput> = { via: 'catalogue'; by: 'quiz' } & (
  | { from: 'question'; fromQuestion(question: TBlockQuestion): TInput }
  | { from: 'pairs'; fromPairs(pairs: TBlockTermPair[]): TInput }
);

/**
 * What the course builder makes of each template the lesson editor offers for an HTML page: the kinds of page it
 * assembles in code from verified items to realise it (`page`), or why it never builds one (`none`). Total over the
 * templates, so a template added or renamed in `HTML_TEMPLATE_IDS` fails the typecheck until it is mapped here. A
 * prototype is a try-it page: a working model of a rule the lesson states, never screens of the product.
 */
export const COURSE_BUILDER_HTML_TEMPLATES = {
  game: { via: 'page', kinds: ['practice', 'challenge'] },
  slides: { via: 'page', kinds: ['recap'] },
  report: { via: 'page', kinds: ['reference'] },
  explainer: { via: 'page', kinds: ['map', 'parts'] },
  dashboard: { via: 'page', kinds: ['dashboard'] },
  prototype: { via: 'page', kinds: ['tryit'] }
} as const satisfies Record<
  THtmlTemplateId,
  { via: 'page'; kinds: readonly [string, ...string[]] } | { via: 'none'; reason: string }
>;

type TBuiltTemplate = {
  [K in THtmlTemplateId]: (typeof COURSE_BUILDER_HTML_TEMPLATES)[K] extends { via: 'page' } ? K : never;
}[THtmlTemplateId];

/** The kinds of HTML page the course builder assembles in code, each realising one template, in the map's order. */
export type TCourseBuilderPageKind = (typeof COURSE_BUILDER_HTML_TEMPLATES)[TBuiltTemplate]['kinds'][number];

export const COURSE_BUILDER_PAGE_KINDS: readonly TCourseBuilderPageKind[] = Object.values(
  COURSE_BUILDER_HTML_TEMPLATES as Record<
    THtmlTemplateId,
    { via: 'page'; kinds: readonly TCourseBuilderPageKind[] } | { via: 'none' }
  >
).flatMap((template) => (template.via === 'page' ? template.kinds : []));

/**
 * Whole pages the course builder assembles in code from verified items, one block each: a course's matching game of
 * its key terms, its recap deck, quick reference and map, and a dashboard the writer may show in place of chart
 * candidates that share their rows. The host compiles each into a sandboxed page with fixed
 * markup and script, styled by a theme a model wrote and a browser harness verified, or by the default theme.
 * `templates` maps each template the lesson editor offers to its page kind or to why it is never built. Only an HTML
 * page type without an assistant contract may use it.
 */
type TPagePolicy = {
  via: 'page';
  templates: typeof COURSE_BUILDER_HTML_TEMPLATES;
};

/**
 * How the course builder may use one block type:
 * - `native`: its own lesson blocks become this type at export (text and callouts a note, an image, a video).
 * - `catalogue` `by: 'writer'`: the lesson writer writes it through its `agent` contract, and the course is checked by
 *   `check`. `claims` checks its text against the pages it cites like lesson text. `figures` also requires every number
 *   of its input to be written in the text it cites, in one unit form and as a quantity (not a year, version, id or
 *   phone number), then asks `figures` what else that text rules out.
 * - `catalogue` `by: 'quiz'`: the quiz stage writes it for a lesson `from` a single-answer `question` or
 *   from term `pairs`, checked like quiz questions; code places it after the teaching it covers through
 *   `fromQuestion` or `fromPairs`. The lesson writer is never offered it.
 * - `page`: code assembles verified items (a course's key terms for its matching game, its objectives, procedures and
 *   tables for the other pages) and the host compiles them into one sandboxed HTML page; only the HTML page type,
 *   which has no `agent` contract, can be `page`.
 * - `none`: the builder never makes it, for `reason`.
 */
export type TCourseBuilderBlockPolicy<TInput = Record<string, unknown>> =
  | { via: 'native' }
  | { via: 'none'; reason: string }
  | TPagePolicy
  | TWriterAuthoredPolicy<TInput>
  | TQuizAuthoredPolicy<TInput>;

const MONTH_NAMES = [
  'jan(?:uary)?',
  'feb(?:ruary)?',
  'mar(?:ch)?',
  'apr(?:il)?',
  'may',
  'june?',
  'july?',
  'aug(?:ust)?',
  'sep(?:t(?:ember)?)?',
  'oct(?:ober)?',
  'nov(?:ember)?',
  'dec(?:ember)?'
];
const MONTH_PATTERNS = MONTH_NAMES.map((name) => new RegExp(`\\b${name}\\b`));

/** A month or quarter match counts only when the rest of the label is also a date: a year, another month or nothing. */
function hasOnlyDateParts(text: string): boolean {
  const residue = text
    .replace(/\b(?:19|20)\d{2}[-/.]\d{1,2}\b/g, '')
    .replace(/\b(?:19|20)\d{2}\b/g, '')
    .replace(/\bq[1-4]\b/g, '')
    .replace(new RegExp(`\\b(?:${MONTH_NAMES.join('|')})\\b`, 'g'), '')
    .replace(/[\s,./-]+/g, '');

  return residue === '';
}

/** Where a chart label sits in time, for ordering: a year, a quarter or month of one, a month, or "Week 3"; else null. */
export function chartTimeKey(label: string): number | null {
  const text = label.trim().toLowerCase();
  const counted = text.match(/^(?:week|day|month|year)\s*(\d+)$/)?.[1];
  if (counted) return Number(counted);

  const year = text.match(/\b((?:19|20)\d{2})\b/)?.[1];
  const numericMonth = text.match(/\b(?:19|20)\d{2}[-/.](\d{1,2})\b/)?.[1];
  const quarter = text.match(/\bq([1-4])\b/)?.[1];
  const month = MONTH_PATTERNS.findIndex((pattern) => pattern.test(text));
  if (!year && !quarter && month < 0) return null;
  if ((month >= 0 || quarter) && !hasOnlyDateParts(text)) return null;

  const within = numericMonth ? Number(numericMonth) : quarter ? Number(quarter) * 3 : month + 1;

  return Number(year ?? 0) * 100 + within;
}

/** The time basis a chart label is written in: what its time key counts, so a line never mixes bases. */
export function chartTimeBasis(label: string): string | null {
  const text = label.trim().toLowerCase();
  const counted = text.match(/^(week|day|month|year)\s*\d+$/)?.[1];
  if (counted) return counted;

  const year = /\b(?:19|20)\d{2}\b/.test(text);
  const numericMonth = /\b(?:19|20)\d{2}[-/.]\d{1,2}\b/.test(text);
  const quarter = /\bq[1-4]\b/.test(text);
  const month = MONTH_PATTERNS.some((pattern) => pattern.test(text));
  if (!year && !quarter && !month) return null;
  if ((month || quarter) && !hasOnlyDateParts(text)) return null;

  return [year ? 'year' : null, numericMonth ? 'month' : quarter ? 'quarter' : month ? 'month' : null]
    .filter(Boolean)
    .join('-');
}

const PARTS_OF_A_TOTAL = /\b(?:of (?:the |all |a )?total|in total|share of|breakdown|make up|accounts? for)\b/i;

/**
 * The chart rules code can check against what the cited text shows: at least 2 points; a pie or donut only for
 * percentages that sum to about 100 or values the text calls parts of one total; a line only for labels that are
 * points in time, in order.
 */
export function chartFigureProblems(
  input: { type: string; points: Array<{ label: string; value: number }> },
  cited: TBlockFigures
): string[] {
  if (input.points.length < 2) return ['a chart needs at least 2 values'];

  const total = input.points.reduce((sum, point) => sum + point.value, 0);
  if (
    (input.type === 'pie' || input.type === 'donut') &&
    !(cited.unit === '%' && Math.abs(total - 100) <= 1) &&
    !PARTS_OF_A_TOTAL.test(cited.text)
  ) {
    return [
      `a ${input.type} chart needs percentages that sum to 100 or parts of one total the text names; use a bar chart`
    ];
  }

  const times = input.points.map((point) => chartTimeKey(point.label));
  const bases = input.points.map((point) => chartTimeBasis(point.label));
  const mixedBases = new Set(bases.filter((basis): basis is string => basis !== null)).size > 1;
  if (
    input.type === 'line' &&
    (mixedBases || times.some((time, index) => time === null || (index > 0 && time <= (times[index - 1] ?? Infinity))))
  ) {
    return ['a line chart needs labels that are points in time, on one time basis, in order; use a bar chart'];
  }

  return [];
}

const MAX_CHART_LABEL = 60;
/** Longer, the heading is a sentence of the page rather than a name for the table, and the title is the header alone. */
const MAX_CHART_TITLE = 120;

/**
 * A chart of one column of numbers, titled by the heading it sits under and its column header in the source's words: a
 * pie for percentages that sum to about 100, a line for labels that are points in time in order, else a bar. Null when
 * a label is too long for the chart or nothing short names it.
 */
export function chartFromTable(table: TBlockTable): {
  title: string;
  type: 'bar' | 'line' | 'pie';
  points: Array<{ id: string; label: string; value: number }>;
} | null {
  const named = [table.caption, table.measure].filter(Boolean).join(': ');
  const title = named.length <= MAX_CHART_TITLE ? named : table.measure;
  if (!title || title.length > MAX_CHART_TITLE || table.rows.some((row) => row.label.length > MAX_CHART_LABEL))
    return null;

  const total = table.rows.reduce((sum, row) => sum + row.value, 0);
  const times = table.rows.map((row) => chartTimeKey(row.label));
  const bases = new Set(table.rows.map((row) => chartTimeBasis(row.label)).filter((basis) => basis !== null));
  const ordered =
    times.every((time, index) => time !== null && (index === 0 || time > (times[index - 1] ?? Infinity))) &&
    bases.size <= 1;
  const type = table.unit === '%' && Math.abs(total - 100) <= 1 ? 'pie' : ordered ? 'line' : 'bar';

  return {
    title,
    type,
    points: table.rows.map((row, index) => ({ id: `p${index + 1}`, label: row.label, value: row.value }))
  };
}

/**
 * The course builder's policy for every block type. Adding a type to `BLOCK_DEFINITIONS` fails the typecheck until it
 * is classified here; only a type with an `agent` contract can be `catalogue`, and only an HTML page type without one
 * can be `page`.
 */
export const COURSE_BUILDER_BLOCKS = {
  note: { via: 'native' },
  image: { via: 'native' },
  video: { via: 'native' },
  process: {
    via: 'catalogue',
    by: 'writer',
    check: 'claims',
    withItemImage: (input, index, image) => ({
      ...input,
      steps: input.steps.map((step, position) => (position === index ? { ...step, imageUrl: image.url } : step))
    }),
    procedure: (input) => input.steps.map(({ heading, body }) => ({ heading, body }))
  },
  tabs: {
    via: 'catalogue',
    by: 'writer',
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
    via: 'catalogue',
    by: 'quiz',
    from: 'pairs',
    fromPairs: (pairs) => ({
      cards: pairs.map((pair, index) => ({ id: `card-${index + 1}`, question: pair.term, answer: pair.meaning }))
    })
  },
  multiple_choice: {
    via: 'catalogue',
    by: 'quiz',
    from: 'question',
    fromQuestion: (question) => ({
      question: question.prompt,
      options: question.options.map((option, index) => ({ id: `option-${index + 1}`, text: option.label })),
      correctOptionId: `option-${question.options.findIndex((option) => option.correct) + 1}`,
      explanation: question.why
    })
  },
  chart: {
    via: 'catalogue',
    by: 'writer',
    check: 'figures',
    rule: [
      'A chart shows how several things a source gives numbers for compare, such as counts, shares or scores in one',
      'unit: one point a value, labelled as the source labels it. A bar chart, unless the values are percentages of one',
      'total (pie) or points in time in order (line). Not for years, versions, ids or phone numbers.'
    ].join(' '),
    figures: chartFigureProblems,
    fromTable: chartFromTable
  },
  slides: { via: 'none', reason: 'It embeds a third-party deck the customer must own.' },
  document: {
    via: 'none',
    reason: "It needs a file uploaded into the organisation's storage; the builder cites the source file instead."
  },
  html: { via: 'page', templates: COURSE_BUILDER_HTML_TEMPLATES }
} satisfies {
  [K in TBlockType]: K extends TAgentAuthoredBlockType
    ? TCourseBuilderBlockPolicy<TAgentInputOf<K>>
    :
        | Extract<TCourseBuilderBlockPolicy, { via: 'native' | 'none' }>
        | (K extends typeof htmlBlock.key ? TPagePolicy : never);
};

/** The block type the course builder's pages become, the one `COURSE_BUILDER_BLOCKS` marks `page`. */
export type TCourseBuilderPageBlockType = {
  [K in TBlockType]: (typeof COURSE_BUILDER_BLOCKS)[K] extends { via: 'page' } ? K : never;
}[TBlockType];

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

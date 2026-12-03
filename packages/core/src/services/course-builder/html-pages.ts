import { ENGLISH_PACKAGE_LABELS, ModelTruncatedError, type LlmClient, type PageLabels } from '@cio/course-builder';
import { ONBOARDING_BRAND_PRESET_HEX } from '@cio/utils/constants/onboarding';
import { COURSE_BUILDER_PAGE_KINDS, type TCourseBuilderPageKind } from '@cio/utils/validation/block';
import * as csstree from 'css-tree';
import { z } from 'zod';

import { HTML_PAGE_SANDBOX } from '../../utils/html-content';
import { KIT_MARKUP, KIT_PAGE_KINDS, kitPageSizes, ZKitContent, ZKitKindLabels } from './html-page-kit';
import { ALL_BASE_CSS, pageBaseCss, pageScript } from './html-page-templates';

/**
 * Pages code builds as HTML blocks, one kind each: a practice page per section, a course's recap deck, quick
 * reference, course map and data dashboards, and the visual kit's try-it, challenge and parts pages drawn from one
 * lesson's checked visual (`html-page-kit.ts`). Code owns every page's markup and script and fills it from verified data; a
 * model writes only a theme stylesheet per organisation, loaded after the base stylesheet, and a browser harness drives
 * every kind with a theme before it is used. With no verified theme the base stylesheet is the look. Bump the version
 * when the data, the markup or the class names change, so stored themes of the old contract are not reused.
 */
export const PAGE_CONTRACT_VERSION = 6;

/** One kind for each HTML template the course builder realises (`COURSE_BUILDER_HTML_TEMPLATES`). */
export const PAGE_KINDS = COURSE_BUILDER_PAGE_KINDS;
export type TPageKind = TCourseBuilderPageKind;

/**
 * A compiled page stays small enough for "Edit with AI" to rewrite it whole: that request may write 32,000 output
 * tokens (`MAX_OUTPUT_TOKENS` in the API's html-generation), and half of them at 3 bytes a token is 48,000 bytes
 * (compiled pages measure 2.6–3.6 bytes a token, a theme 2.3).
 */
export const PAGE_MAX_BYTES = 48_000;
export const PAGE_THEME_MAX_BYTES = 12_000;
export const PRACTICE_MIN_ITEMS = 3;
export const PRACTICE_MAX_ITEMS = 8;
export const PRACTICE_MAX_ROUNDS = 4;
export const PAGE_TEXT_LIMITS = {
  title: 200,
  term: 80,
  meaning: 300,
  practiceMeaning: 200,
  step: 160,
  prompt: 200,
  label: 80,
  point: 300,
  heading: 200,
  body: 800,
  cell: 80
} as const;

const PAGE_MIN_HEIGHT = 160;
const PAGE_MAX_HEIGHT = 2000;
/** Room under the measured page, so a line that wraps differently in the learner's browser is not cut. */
const PAGE_HEIGHT_MARGIN = 64;

const DATA_ELEMENT_ID = 'page-data';

const text = (max: number) => z.string().trim().min(1).max(max);
const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const label = text(PAGE_TEXT_LIMITS.label);
const distinct = (values: string[]) =>
  new Set(values.map((value) => value.trim().toLowerCase())).size === values.length;

export const ZPageKindLabels = {
  practice: z.object({
    matchInstruction: label,
    orderInstruction: label,
    check: label,
    retry: label,
    next: label,
    restart: label,
    moveUp: label,
    moveDown: label,
    result: label.refine((value) => value.includes('{correct}') && value.includes('{total}')),
    round: label.refine((value) => value.includes('{n}') && value.includes('{total}'))
  }),
  recap: z.object({
    title: label,
    previous: label,
    next: label,
    slide: label.refine((value) => value.includes('{n}') && value.includes('{total}')),
    youCanNow: label,
    keyTerms: label,
    outcomes: label
  }),
  reference: z.object({
    title: label,
    filter: label,
    terms: label,
    procedures: label,
    figures: label,
    taughtIn: label.refine((value) => value.includes('{lesson}')),
    noMatches: label,
    showAll: label.refine((value) => value.includes('{n}'))
  }),
  map: z.object({
    title: label,
    hint: label,
    objectives: label,
    keyTerms: label,
    lessons: label.refine((value) => value.includes('{n}'))
  }),
  dashboard: z.object({ measure: label }),
  ...ZKitKindLabels
} satisfies Record<TPageKind, z.ZodTypeAny>;

export const ZPracticeMatchRound = z
  .object({
    type: z.literal('match'),
    pairs: z
      .array(z.object({ id, term: text(PAGE_TEXT_LIMITS.term), meaning: text(PAGE_TEXT_LIMITS.practiceMeaning) }))
      .min(PRACTICE_MIN_ITEMS)
      .max(PRACTICE_MAX_ITEMS)
  })
  .refine(
    (round) =>
      distinct(round.pairs.map((pair) => pair.id)) &&
      distinct(round.pairs.map((pair) => pair.term)) &&
      distinct(round.pairs.map((pair) => pair.meaning)),
    { message: 'pairs need distinct ids, terms and meanings' }
  );

/** Steps in their correct order; the page shuffles them. */
export const ZPracticeOrderRound = z
  .object({
    type: z.literal('order'),
    prompt: text(PAGE_TEXT_LIMITS.prompt),
    steps: z
      .array(z.object({ id, text: text(PAGE_TEXT_LIMITS.step) }))
      .min(PRACTICE_MIN_ITEMS)
      .max(PRACTICE_MAX_ITEMS)
  })
  .refine((round) => distinct(round.steps.map((step) => step.id)) && distinct(round.steps.map((step) => step.text)), {
    message: 'steps need distinct ids and texts'
  });

const points = (max: number) => z.array(text(PAGE_TEXT_LIMITS.point)).max(max);
const terms = (max: number) => z.array(text(PAGE_TEXT_LIMITS.term)).max(max);

/** What each kind of page shows, as the course builder's page entry builds it; the export adds language and labels. */
export const ZPageContent = {
  practice: z.object({
    kind: z.literal('practice'),
    rounds: z
      .array(z.union([ZPracticeMatchRound, ZPracticeOrderRound]))
      .min(1)
      .max(PRACTICE_MAX_ROUNDS)
  }),
  recap: z.object({
    kind: z.literal('recap'),
    sections: z
      .array(z.object({ title: text(PAGE_TEXT_LIMITS.title), points: points(8).min(1), terms: terms(12) }))
      .min(2)
      .max(12),
    outcomes: points(8)
  }),
  reference: z
    .object({
      kind: z.literal('reference'),
      terms: z
        .array(
          z.object({
            term: text(PAGE_TEXT_LIMITS.term),
            meaning: text(PAGE_TEXT_LIMITS.meaning),
            lesson: text(PAGE_TEXT_LIMITS.title)
          })
        )
        .max(60),
      procedures: z
        .array(
          z.object({
            id,
            title: text(PAGE_TEXT_LIMITS.title),
            lesson: text(PAGE_TEXT_LIMITS.title),
            steps: z
              .array(
                z.object({
                  heading: text(PAGE_TEXT_LIMITS.heading),
                  body: z.string().trim().max(PAGE_TEXT_LIMITS.body)
                })
              )
              .min(1)
              .max(20)
          })
        )
        .max(40)
        .refine((procedures) => distinct(procedures.map((procedure) => procedure.id)), {
          message: 'procedures need distinct ids'
        }),
      /**
       * How many rows of each list show before its own "show all" button, when all of them would make the page taller
       * than its frame; `compileHtmlPage` sets it from the theme's heights.
       */
      fold: z
        .object({ terms: z.number().int().min(0).optional(), procedures: z.number().int().min(0).optional() })
        .optional(),
      tables: z
        .array(
          z
            .object({
              caption: z.string().trim().max(PAGE_TEXT_LIMITS.title),
              label: z.string().trim().max(PAGE_TEXT_LIMITS.cell),
              columns: z.array(text(PAGE_TEXT_LIMITS.cell)).min(1).max(6),
              rows: z
                .array(z.object({ label: text(PAGE_TEXT_LIMITS.cell), values: z.array(text(PAGE_TEXT_LIMITS.cell)) }))
                .min(1)
                .max(30)
            })
            .refine((table) => table.rows.every((row) => row.values.length === table.columns.length), {
              message: 'every row needs one value a column'
            })
        )
        .max(8)
    })
    .refine((page) => page.terms.length + page.procedures.length + page.tables.length > 0, {
      message: 'a quick reference needs at least one entry'
    })
    .refine(
      (page) =>
        (page.fold?.terms ?? -Infinity) <= page.terms.length - 2 &&
        (page.fold?.procedures ?? -Infinity) <= page.procedures.length - 2,
      { message: 'a fold must leave at least two rows of its list behind the show-all button' }
    ),
  map: z.object({
    kind: z.literal('map'),
    sections: z
      .array(
        z.object({
          title: text(PAGE_TEXT_LIMITS.title),
          lessons: z
            .array(z.object({ id, title: text(PAGE_TEXT_LIMITS.title), points: points(8), terms: terms(12) }))
            .min(1)
            .max(20)
        })
      )
      .min(2)
      .max(12),
    /** Sections open one at a time, each closed one showing its title and lesson count; set when the open map is taller than its frame. */
    accordion: z.boolean().optional()
  }),
  dashboard: z
    .object({
      kind: z.literal('dashboard'),
      /** Absent when the table's caption is long; the export then titles the page by its lesson. */
      title: text(PAGE_TEXT_LIMITS.title).optional(),
      /** One table a group, each with the same measures; a second switcher picks the group when there are several. */
      groups: z
        .array(
          z.object({
            id,
            name: text(PAGE_TEXT_LIMITS.cell).optional(),
            rows: z.array(text(PAGE_TEXT_LIMITS.cell)).min(2).max(20),
            measures: z
              .array(
                z.object({
                  id,
                  name: text(PAGE_TEXT_LIMITS.cell),
                  values: z.array(z.number().finite()),
                  shown: z.array(text(PAGE_TEXT_LIMITS.cell))
                })
              )
              .min(2)
              .max(6)
          })
        )
        .min(1)
        .max(8)
    })
    .refine(
      (page) => {
        const measures = JSON.stringify(page.groups[0].measures.map(({ id, name }) => [id, name]));

        return (
          distinct(page.groups.map((group) => group.id)) &&
          (page.groups.length === 1 || distinct(page.groups.map((group) => group.name ?? ''))) &&
          page.groups.every(
            (group) =>
              distinct(group.rows) &&
              JSON.stringify(group.measures.map(({ id, name }) => [id, name])) === measures &&
              group.measures.every(
                (measure) => measure.values.length === group.rows.length && measure.shown.length === group.rows.length
              )
          )
        );
      },
      {
        message:
          'groups need distinct ids, named apart when there are several, the same measures, distinct rows and one value a row'
      }
    ),
  ...ZKitContent
} satisfies Record<TPageKind, z.ZodTypeAny>;

export const ZPageInput = z.union([
  ZPageContent.practice,
  ZPageContent.recap,
  ZPageContent.reference,
  ZPageContent.map,
  ZPageContent.dashboard
]);
export type TPageInput = z.infer<typeof ZPageInput>;

const pageData = <K extends TPageKind>(kind: K) =>
  z
    .object({
      version: z.literal(PAGE_CONTRACT_VERSION),
      lang: z.string().min(2).max(35),
      dir: z.enum(['ltr', 'rtl']),
      title: text(PAGE_TEXT_LIMITS.title),
      labels: ZPageKindLabels[kind]
    })
    .and(ZPageContent[kind]);

export const ZPageData = z.union([
  pageData('practice'),
  pageData('recap'),
  pageData('reference'),
  pageData('map'),
  pageData('dashboard'),
  pageData('tryit'),
  pageData('challenge'),
  pageData('parts')
]);
export type TPageData = z.infer<typeof ZPageData>;
export type TPageDataOf<K extends TPageKind> = Extract<TPageData, { kind: K }>;
export type TPracticeData = TPageDataOf<'practice'>;
export type TPracticeRound = TPracticeData['rounds'][number];

/**
 * Measured page heights in px at 360 px wide: for each measure of a page's size (a practice round type, or a kind), the
 * height at each size the harness measured.
 */
export type TPageHeights = Record<string, Record<string, number>>;

export const DEFAULT_PAGE_LABELS: PageLabels = ENGLISH_PACKAGE_LABELS.pages!;

/** About how many characters a line holds at 360 px, inside a card or button. */
const LINE_CHARS = 34;
/** About how many characters a line of a page's title holds at 360 px. */
const TITLE_CHARS = 26;
const lines = (text: string) => Math.max(1, Math.ceil(text.length / LINE_CHARS));
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/**
 * What a page's height grows with, in lines at 360 px (an item's padding counts as one): each round of a practice page
 * (by its items), and the fullest slide, the entries, the sections and lessons with the fullest lesson, or the rows of
 * the largest group of the other kinds.
 */
export function pageSizes(data: TPageData): Array<[string, number]> {
  switch (data.kind) {
    case 'practice':
      return data.rounds.map((round) => [
        `practice:${round.type}`,
        round.type === 'match' ? round.pairs.length : round.steps.length
      ]);
    case 'recap':
      return [
        [
          'recap',
          Math.max(
            2 + lines(data.title) + sum(data.sections.map((section) => lines(section.title))),
            1 + sum(data.outcomes.map(lines)),
            ...data.sections.map(
              (section) =>
                3 + lines(section.title) + sum(section.points.map(lines)) + Math.ceil(section.terms.length / 2)
            )
          )
        ]
      ];
    case 'reference':
      return [
        [
          'reference',
          lines(data.title) +
            sum(
              data.terms
                .slice(0, data.fold?.terms ?? data.terms.length)
                .map((term) => 1 + lines(term.term) + lines(term.meaning) + lines(`${term.lesson} ..........`))
            ) +
            sum(
              data.procedures
                .slice(0, data.fold?.procedures ?? data.procedures.length)
                .map((procedure) => 1 + lines(procedure.title) + lines(`${procedure.lesson} ..........`))
            ) +
            (data.fold?.terms === undefined ? 0 : 2) +
            (data.fold?.procedures === undefined ? 0 : 2) +
            sum(data.tables.map((table) => 2 + table.rows.length * (1 + table.columns.length)))
        ]
      ];
    case 'map': {
      const lessons = data.sections.flatMap((section) => section.lessons);
      const detail = Math.max(
        0,
        ...lessons.map(
          (lesson) => 4 + lines(lesson.title) + sum(lesson.points.map(lines)) + Math.ceil(lesson.terms.length / 2)
        )
      );

      const nodes = (list: typeof lessons) => sum(list.map((lesson) => 2 + lines(lesson.title)));

      return data.accordion
        ? [
            [
              'map:accordion',
              lines(data.title) +
                sum(data.sections.map((section) => 3 + lines(section.title))) +
                Math.max(...data.sections.map((section) => nodes(section.lessons))) +
                detail
            ]
          ]
        : [
            [
              'map',
              lines(data.title) +
                sum(data.sections.map((section) => 2 + lines(section.title))) +
                nodes(lessons) +
                detail
            ]
          ];
    }
    case 'dashboard':
      return [
        [
          'dashboard',
          2 * Math.ceil(data.title.length / TITLE_CHARS) +
            (data.groups.length > 1 ? sum(data.groups.map((group) => 1 + 2 * lines(group.name ?? ''))) : 0) +
            Math.max(...data.groups.map((group) => sum(group.rows.map((row) => 2 + lines(row)))))
        ]
      ];
    case 'tryit':
    case 'challenge':
    case 'parts':
      return kitPageSizes(data);
  }
}

/** The height at `size` from measured heights: read between two measured sizes, and past the largest along its slope. */
function heightAt(measured: Record<string, number> | undefined, size: number): number {
  const known = Object.entries(measured ?? {})
    .map(([at, height]) => [Number(at), height] as const)
    .sort((left, right) => left[0] - right[0]);
  if (!known.length) return PAGE_MAX_HEIGHT;
  if (known.length === 1 || size <= known[0][0]) return known[0][1];

  const after = known.findIndex(([at]) => at >= size);
  const [[x0, y0], [x1, y1]] = after > 0 ? [known[after - 1], known[after]] : known.slice(-2);

  return y0 + ((y1 - y0) * (size - x0)) / (x1 - x0 || 1);
}

/** The height a page's content needs, margin included, from the measured heights of its theme. */
function contentHeight(data: TPageData, heights: TPageHeights): number {
  return (
    Math.ceil(Math.max(...pageSizes(data).map(([key, size]) => heightAt(heights[key], size)))) + PAGE_HEIGHT_MARGIN
  );
}

/** The iframe height a page needs, from the measured heights of its theme, within the block's limits. */
export function pageHeight(data: TPageData, heights: TPageHeights): number {
  return Math.min(PAGE_MAX_HEIGHT, Math.max(PAGE_MIN_HEIGHT, contentHeight(data, heights)));
}

/** The fewest rows of a folded list that still show. */
const FOLD_MIN_ROWS = 3;

/**
 * A page taller than its frame, made to fit: a course map becomes an accordion, and each long list of a quick
 * reference shows the rows that fit behind its own "show all" button, the height shared out a row at a time to the
 * list showing fewer, at least three rows each, and never hiding a single row. The frame is sized for that state, so it
 * never cuts a row. Unchanged when it fits, sets its own fold or accordion, or the theme measured no heights for it.
 */
function folded(data: TPageData, heights: TPageHeights): TPageData {
  if (data.kind === 'map') {
    if (data.accordion !== undefined || !heights.map || contentHeight(data, heights) <= PAGE_MAX_HEIGHT) return data;

    return { ...data, accordion: true };
  }
  if (data.kind !== 'reference' || data.fold !== undefined || !heights.reference) return data;
  if (contentHeight(data, heights) <= PAGE_MAX_HEIGHT) return data;

  const total = { terms: data.terms.length, procedures: data.procedures.length };
  const shown = { terms: Math.min(FOLD_MIN_ROWS, total.terms), procedures: Math.min(FOLD_MIN_ROWS, total.procedures) };
  const fold = (rows: typeof shown) => ({
    ...(rows.terms <= total.terms - 2 ? { terms: rows.terms } : {}),
    ...(rows.procedures <= total.procedures - 2 ? { procedures: rows.procedures } : {})
  });
  const fits = (rows: typeof shown) => contentHeight({ ...data, fold: fold(rows) }, heights) <= PAGE_MAX_HEIGHT;

  for (;;) {
    const next = (['terms', 'procedures'] as const)
      .filter((list) => shown[list] < total[list])
      .sort((left, right) => shown[left] - shown[right])
      .find((list) => fits({ ...shown, [list]: shown[list] + 1 }));
    if (!next) break;
    shown[next] += 1;
  }

  return Object.keys(fold(shown)).length ? { ...data, fold: fold(shown) } : data;
}

/** The JSON of the data, safe inside a script element: no `<`, `>` or `&`, and no line separators. */
function scriptJson(data: TPageData): string {
  return JSON.stringify(data).replace(
    /[<>&\u2028\u2029]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`
  );
}

/** A theme a page is compiled with: its stylesheet and the heights the harness measured with it. */
export interface TPageThemeStyle {
  css: string;
  heights: TPageHeights;
}

/**
 * The page a block stores: the kind's base stylesheet, the theme as `checkPageTheme` writes it back, the data and the
 * kind's script, and the iframe height it needs. Throws when the data is not valid, the theme fails `checkPageTheme`
 * (so a stored or reused theme is checked every time it is inlined) or the page passes `PAGE_MAX_BYTES`.
 */
export function compileHtmlPage(data: TPageData, theme: TPageThemeStyle): { html: string; height: number } {
  const checked = theme.css.trim() ? checkPageTheme(theme.css) : null;
  if (checked?.problems.length) throw new PageThemeRefusedError(`The theme fails its checks: ${checked.problems[0]}`);
  const css = checked?.css ?? '';
  const parsed = folded(ZPageData.parse(data), theme.heights);
  const html = [
    '<!doctype html>',
    '<html>',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<style>${pageBaseCss(parsed.kind)}</style>`,
    ...(css ? [`<style>${css}</style>`] : []),
    '</head>',
    '<body>',
    `<main class="cio-page cio-${parsed.kind}" data-page="${parsed.kind}" data-state="loading"></main>`,
    `<script type="application/json" id="${DATA_ELEMENT_ID}">${scriptJson(parsed)}</script>`,
    `<script>${pageScript(parsed.kind)}</script>`,
    '</body>',
    '</html>'
  ].join('\n');
  const bytes = new TextEncoder().encode(html).length;
  if (bytes > PAGE_MAX_BYTES)
    throw new PageTooLargeError(`The ${parsed.kind} page is ${bytes} bytes, over ${PAGE_MAX_BYTES}`);
  const needed = theme.heights[parsed.kind] ? contentHeight(parsed, theme.heights) : 0;
  if (KIT_PAGE_KINDS.some((kind) => kind === parsed.kind) && needed > PAGE_MAX_HEIGHT)
    throw new PageTooTallError(`The ${parsed.kind} page needs ${needed} px, over the ${PAGE_MAX_HEIGHT} px frame`);

  return { html, height: pageHeight(parsed, theme.heights) };
}

export class PageTooLargeError extends Error {
  override name = 'PageTooLargeError';
}

/** A kit page taller than its frame: it has no fold, so it is not built rather than cut. */
export class PageTooTallError extends Error {
  override name = 'PageTooTallError';
}

export class PageThemeRefusedError extends Error {
  override name = 'PageThemeRefusedError';
}

/**
 * The entries of a page that grows with its course, in course order, and the page keeping only the first `count`:
 * a quick reference's terms, procedures and tables, ordered by the lesson that teaches each (`lessonOrder` holds the
 * course's lesson titles; a table names no lesson, so it comes after them all), a course map's lessons and a recap's
 * sections. Null for a practice page and a dashboard, whose size is set by one section or one table.
 */
function courseEntries(
  data: TPageData,
  lessonOrder: readonly string[]
): { total: number; keep: (count: number) => TPageData } | null {
  if (data.kind === 'reference') {
    const { fold: _fold, ...page } = data;
    const at = (lesson: string) => {
      const index = lessonOrder.indexOf(lesson);
      return index < 0 ? lessonOrder.length : index;
    };
    const entries = [
      ...page.terms.map((term) => ({ at: at(term.lesson), entry: term as object })),
      ...page.procedures.map((procedure) => ({ at: at(procedure.lesson), entry: procedure as object })),
      ...page.tables.map((table) => ({ at: lessonOrder.length, entry: table as object }))
    ]
      .map((entry, index) => ({ ...entry, index }))
      .sort((left, right) => left.at - right.at || left.index - right.index);

    return {
      total: entries.length,
      keep: (count) => {
        const kept = new Set(entries.slice(0, count).map(({ entry }) => entry));

        return {
          ...page,
          terms: page.terms.filter((term) => kept.has(term)),
          procedures: page.procedures.filter((procedure) => kept.has(procedure)),
          tables: page.tables.filter((table) => kept.has(table))
        };
      }
    };
  }
  if (data.kind === 'map') {
    const { accordion: _accordion, ...page } = data;
    const total = sum(page.sections.map((section) => section.lessons.length));

    return {
      total,
      keep: (count) => {
        let left = count;
        const sections = page.sections
          .map((section) => {
            const lessons = section.lessons.slice(0, Math.max(0, left));
            left -= lessons.length;
            return { ...section, lessons };
          })
          .filter((section) => section.lessons.length);

        return { ...page, sections };
      }
    };
  }
  if (data.kind === 'recap')
    return { total: data.sections.length, keep: (count) => ({ ...data, sections: data.sections.slice(0, count) }) };

  return null;
}

/**
 * `compileHtmlPage`, and for a page that grows with its course (`courseEntries`) and would pass `PAGE_MAX_BYTES`,
 * the page with whole entries left out from the end of the course order until it fits; `left` counts them. Throws
 * when the page is not valid or does not fit even so.
 */
export function fitHtmlPage(
  data: TPageData,
  theme: TPageThemeStyle,
  lessonOrder: readonly string[] = []
): { html: string; height: number; left: number; total: number } {
  const entries = courseEntries(data, lessonOrder);
  const total = entries?.total ?? 0;
  try {
    return { ...compileHtmlPage(data, theme), left: 0, total };
  } catch (error) {
    if (!(error instanceof PageTooLargeError) || !entries) throw error;

    for (let count = total - 1; count > 0; count -= 1) {
      try {
        return { ...compileHtmlPage(entries.keep(count), theme), left: total - count, total };
      } catch (smaller) {
        if (!(smaller instanceof PageTooLargeError)) break;
      }
    }

    throw error;
  }
}

/**
 * The look of pages with no verified theme: the base stylesheet alone, with the heights the harness measured for it
 * (`pnpm --filter @cio/jobs exec vitest run renderer` checks they still hold).
 */
export const DEFAULT_PAGE_THEME: TPageThemeStyle = {
  css: '',
  heights: {
    'practice:match': { 3: 629, 4: 783, 5: 936, 6: 1090, 7: 1243, 8: 1397 },
    'practice:order': { 3: 527, 4: 620, 5: 714, 6: 807, 7: 901, 8: 994 },
    recap: { 8: 359, 15: 572, 22: 785, 32: 1104 },
    reference: { 41: 1287, 101: 2809, 201: 5346, 301: 7884 },
    map: { 32: 790, 52: 1108, 68: 1398, 89: 1734 },
    'map:accordion': { 36: 916, 48: 1112, 56: 1257, 67: 1425 },
    dashboard: { 8: 282, 20: 601, 32: 921, 50: 1400, 62: 1720 },
    tryit: { 42: 1131, 70: 1795, 98: 2460, 140: 3457 },
    challenge: { 30: 803, 39: 982, 57: 1340, 66: 1519 },
    parts: { 19: 522, 25: 742, 33: 956, 43: 1204 }
  }
};

/** What a model designs a theme from. Text only steers the look: a theme cannot add words to a page. */
export interface TPageBrandTokens {
  /** `#rrggbb`. */
  accent: string;
  productName: string;
  /** One line on what the product does, at most 200 characters. */
  summary: string;
}

export interface TPageThemeReport {
  ok: boolean;
  /** Worded for the model, which gets them back to repair the theme. */
  problems: string[];
  heights: TPageHeights;
}

/**
 * Runs every page kind with a theme, as `checkPageTheme` writes it back, through the harness in a headless browser;
 * rejects once `signal` aborts.
 */
export type TVerifyPageTheme = (css: string, signal?: AbortSignal) => Promise<TPageThemeReport>;

/** A theme that passed the harness, as a build stores it and later builds of the organisation reuse it. */
export const ZPageTheme = z.object({
  contractVersion: z.number().int(),
  tokensHash: z.string(),
  css: z.string(),
  heights: z.record(z.string(), z.record(z.string(), z.number())),
  model: z.string(),
  attempts: z.number().int(),
  direction: z.number().int().optional()
});
export type TPageTheme = z.infer<typeof ZPageTheme>;

/**
 * Why a build's pages use the default theme: the host has no browser, the budget has too little left over, no theme
 * passed the harness (`failed`, with its attempts), or designing it threw (`error`).
 */
export const PAGE_THEME_DEFAULT_REASONS = ['no-browser', 'budget', 'failed', 'error'] as const;
export type TPageThemeDefaultReason = (typeof PAGE_THEME_DEFAULT_REASONS)[number];

/**
 * A build's page theme as its job row stores it: claimed by the export designing it, the theme its pages use
 * (designed by this build or reused from an earlier one), or why they use the default theme.
 */
export const ZStoredPageTheme = z.discriminatedUnion('state', [
  z.object({ state: z.literal('designing'), since: z.string() }),
  z.object({ state: z.literal('ready'), theme: ZPageTheme, reusedFrom: z.string().optional() }),
  z.object({
    state: z.literal('default'),
    reason: z.enum(PAGE_THEME_DEFAULT_REASONS),
    attempts: z.number().int().optional()
  })
]);
export type TStoredPageTheme = z.infer<typeof ZStoredPageTheme>;

/**
 * The most a theme may cost: three requests (the first and two repairs) at the `pageTheme` role's 16,000-token output
 * limit on Haiku 5.5, about $0.025, rounded up. A build designs one only when its budget has this much left over.
 */
export const PAGE_THEME_MAX_USD = 0.03;

/** The elements of the pages' markup a theme may select. */
const THEME_ELEMENTS = new Set([
  'html',
  'body',
  'main',
  'section',
  'div',
  'span',
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'strong',
  'em',
  'small',
  'i',
  'button',
  'ul',
  'ol',
  'li',
  'label',
  'input',
  'details',
  'summary',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'svg',
  'rect'
]);
const THEME_PSEUDO_CLASSES = new Set([
  'hover',
  'focus',
  'focus-visible',
  'focus-within',
  'active',
  'disabled',
  'root',
  'empty',
  'first-child',
  'last-child',
  'only-child',
  'first-of-type',
  'last-of-type',
  'nth-child',
  'nth-of-type',
  'nth-last-child',
  'not',
  'is',
  'where',
  'placeholder-shown'
]);
const THEME_PSEUDO_ELEMENTS = new Set(['before', 'after', 'marker', 'placeholder', '-webkit-details-marker']);

/**
 * The properties a theme may set: how things look, never what they say, where they sit in the reading order or which
 * way text runs. Each maps to the keywords it takes when it takes only some (null: any value the value rules allow).
 */
const THEME_PROPERTIES = new Map<string, ReadonlySet<string> | null>([
  ...[
    'color',
    'background',
    'background-color',
    'background-image',
    'background-size',
    'background-position',
    'background-repeat',
    'border',
    'border-color',
    'border-width',
    'border-style',
    'border-radius',
    'border-top',
    'border-right',
    'border-bottom',
    'border-left',
    'border-block',
    'border-inline',
    'border-block-start',
    'border-block-end',
    'border-inline-start',
    'border-inline-end',
    'border-top-color',
    'border-right-color',
    'border-bottom-color',
    'border-left-color',
    'border-top-width',
    'border-right-width',
    'border-bottom-width',
    'border-left-width',
    'border-top-style',
    'border-right-style',
    'border-bottom-style',
    'border-left-style',
    'border-inline-start-color',
    'border-inline-end-color',
    'border-inline-start-width',
    'border-inline-end-width',
    'border-inline-start-style',
    'border-inline-end-style',
    'border-block-start-color',
    'border-block-end-color',
    'border-block-start-width',
    'border-block-end-width',
    'border-top-left-radius',
    'border-top-right-radius',
    'border-bottom-left-radius',
    'border-bottom-right-radius',
    'border-start-start-radius',
    'border-start-end-radius',
    'border-end-start-radius',
    'border-end-end-radius',
    'border-collapse',
    'border-spacing',
    'outline',
    'outline-color',
    'outline-width',
    'outline-style',
    'outline-offset',
    'box-shadow',
    'text-shadow',
    'padding',
    'padding-top',
    'padding-right',
    'padding-bottom',
    'padding-left',
    'padding-block',
    'padding-inline',
    'padding-block-start',
    'padding-block-end',
    'padding-inline-start',
    'padding-inline-end',
    'margin',
    'margin-top',
    'margin-right',
    'margin-bottom',
    'margin-left',
    'margin-block',
    'margin-inline',
    'margin-block-start',
    'margin-block-end',
    'margin-inline-start',
    'margin-inline-end',
    'gap',
    'row-gap',
    'column-gap',
    'width',
    'min-width',
    'max-width',
    'height',
    'min-height',
    'max-height',
    'inline-size',
    'min-inline-size',
    'max-inline-size',
    'block-size',
    'min-block-size',
    'max-block-size',
    'box-sizing',
    'aspect-ratio',
    'flex',
    'flex-grow',
    'flex-shrink',
    'flex-basis',
    'align-items',
    'align-self',
    'align-content',
    'justify-content',
    'justify-items',
    'justify-self',
    'place-items',
    'place-content',
    'grid-template-columns',
    'font',
    'font-family',
    'font-size',
    'font-weight',
    'font-style',
    'font-variant-numeric',
    'line-height',
    'letter-spacing',
    'word-spacing',
    'text-transform',
    'text-decoration',
    'text-decoration-line',
    'text-decoration-color',
    'text-decoration-thickness',
    'text-underline-offset',
    'text-wrap',
    'white-space',
    'overflow-wrap',
    'word-break',
    'hyphens',
    'vertical-align',
    'list-style-position',
    'cursor',
    'accent-color',
    'caret-color',
    'appearance',
    'transition',
    'transition-property',
    'transition-duration',
    'transition-timing-function',
    'transition-delay',
    'opacity',
    'overflow',
    'overflow-x',
    'overflow-y',
    'table-layout',
    'fill',
    'stroke',
    'stroke-width',
    'content'
  ].map((property) => [property, null] as const),
  ['display', new Set(['block', 'inline', 'inline-block', 'flex', 'inline-flex', 'grid', 'inline-grid', 'flow-root'])],
  ['flex-direction', new Set(['row', 'column'])],
  ['flex-wrap', new Set(['nowrap', 'wrap'])],
  ['flex-flow', new Set(['row', 'column', 'nowrap', 'wrap'])],
  ['text-align', new Set(['start', 'end', 'center', 'left', 'right', 'justify'])],
  ['list-style-type', new Set(['none', 'disc', 'circle', 'square'])],
  ['list-style', new Set(['none', 'disc', 'circle', 'square', 'inside', 'outside'])]
]);

/** The functions a value may call: arithmetic, colours, gradients and timing; none loads, counts or adds anything. */
const THEME_FUNCTIONS = new Set([
  'var',
  'calc',
  'min',
  'max',
  'clamp',
  'rgb',
  'rgba',
  'hsl',
  'hsla',
  'hwb',
  'lab',
  'lch',
  'oklab',
  'oklch',
  'color',
  'color-mix',
  'linear-gradient',
  'radial-gradient',
  'conic-gradient',
  'repeating-linear-gradient',
  'repeating-radial-gradient',
  'repeating-conic-gradient',
  'cubic-bezier',
  'steps',
  'repeat',
  'minmax',
  'fit-content'
]);
/** Keywords that bring back the browser's own styles, such as numbered list markers. */
const THEME_FORBIDDEN_KEYWORDS = new Set(['revert', 'revert-layer']);
const THEME_MAX_BREAKPOINTS = 4;
const THEME_MEDIA =
  /^(?:\((?:min|max)-width:\d+(?:\.\d+)?px\)(?: and \((?:min|max)-width:\d+(?:\.\d+)?px\))?|\(prefers-reduced-motion:(?:reduce|no-preference)\))$/;

/** The classes and attributes of the pages' markup, from the base stylesheet and the markup the theme request shows. */
let contractNames: { classes: Set<string>; attributes: Set<string> } | null = null;
function themeContract(): { classes: Set<string>; attributes: Set<string> } {
  const source = ALL_BASE_CSS + MARKUP + PAGE_KINDS.map((kind) => pageScript(kind)).join('');
  contractNames ??= {
    classes: new Set([
      ...[...source.matchAll(/\bcio-[a-z0-9-]+/g)].map((match) => match[0]),
      ...PAGE_KINDS.map((kind) => `cio-${kind}`)
    ]),
    attributes: new Set([
      'open',
      'dir',
      'lang',
      'disabled',
      'hidden',
      'tabindex',
      'role',
      'type',
      ...[...source.matchAll(/\b(?:data|aria)-[a-z-]+/g)].map((match) => match[0])
    ])
  };

  return contractNames;
}

/** The only characters a theme may show through `content`: a space and these marks, never a letter or digit of any script. */
const THEME_CONTENT_SYMBOLS = new Set([...' ✓✔✕✖✗✘★☆•·–—−+→←↑↓▲▼◀▶▸▾›‹○●■□◆◇']);
/** Marks that say "right" and marks that say "wrong": neither may sit on the other's state. */
const THEME_RIGHT_MARKS = new Set([...'✓✔★☆']);
const THEME_WRONG_MARKS = new Set([...'✕✖✗✘']);

/**
 * Attributes whose value is a pair's or a step's id. Ids are the same on every page (p1, s1, …), so a theme that
 * matched a value could mark a term and its meaning alike; it may select them by presence only.
 */
const THEME_ID_ATTRIBUTES = new Set(['data-term', 'data-meaning', 'data-step', 'data-paired']);

/**
 * The most a length may be, in px, on a property whose large value paints over its neighbours. A length carried in
 * through `var()` or arithmetic is not seen here; the harness catches what that hides (text that is not painted).
 */
const THEME_LENGTH_CAPS = new Map([
  ['outline', 8],
  ['outline-width', 8],
  ['outline-offset', 8],
  ['letter-spacing', 8],
  ['word-spacing', 8],
  ['text-shadow', 24],
  ['box-shadow', 64]
]);

type CssNode = { type: string; [key: string]: unknown };
const nodesOf = (node: unknown): CssNode[] =>
  (node as { children?: { toArray(): CssNode[] } | null } | null)?.children?.toArray() ?? [];

function selectorProblems(selector: CssNode, problems: Set<string>): void {
  const { classes, attributes } = themeContract();
  for (const node of nodesOf(selector)) {
    switch (node.type) {
      case 'Selector':
        selectorProblems(node, problems);
        break;
      case 'Combinator':
        break;
      case 'TypeSelector':
        if (node.name !== '*' && !THEME_ELEMENTS.has(String(node.name).toLowerCase()))
          problems.add(`Forbidden: the element selector "${node.name}"; select the pages' own elements and classes.`);
        break;
      case 'ClassSelector':
        if (!classes.has(String(node.name)))
          problems.add(`Forbidden: the class ".${node.name}" is not one of the pages' classes.`);
        break;
      case 'AttributeSelector': {
        const name = String((node.name as CssNode | undefined)?.name);
        if (THEME_ID_ATTRIBUTES.has(name) && node.matcher)
          problems.add(
            `Forbidden: the attribute selector [${name}${node.matcher}…]; select ${name} by presence only, never one pair or step by its id.`
          );
        else if (!attributes.has(name) || (node.matcher && node.matcher !== '='))
          problems.add(
            `Forbidden: the attribute selector [${name}${node.matcher ?? ''}]; select only the pages' own attributes, by presence or exact value.`
          );
        break;
      }
      case 'PseudoClassSelector': {
        const name = String(node.name).toLowerCase();
        if (!THEME_PSEUDO_CLASSES.has(name)) problems.add(`Forbidden: the pseudo-class :${name}.`);
        for (const child of nodesOf(node)) {
          if (child.type === 'SelectorList') for (const each of nodesOf(child)) selectorProblems(each, problems);
          else if (child.type !== 'Nth') problems.add(`Forbidden: the argument of :${name}.`);
        }
        break;
      }
      case 'PseudoElementSelector':
        if (!THEME_PSEUDO_ELEMENTS.has(String(node.name).toLowerCase()) || nodesOf(node).length)
          problems.add(`Forbidden: the pseudo-element ::${node.name}.`);
        break;
      default:
        problems.add(
          `Forbidden: a ${node.type === 'IdSelector' ? 'selector by id' : node.type === 'NestingSelector' ? 'nested rule' : 'selector part'} ("${node.name ?? node.type}").`
        );
    }
  }
}

function valueProblems(property: string, value: CssNode, problems: Set<string>, insideFunction = false): void {
  const keywords = THEME_PROPERTIES.get(property);
  for (const node of nodesOf(value)) {
    switch (node.type) {
      case 'Identifier': {
        const name = String(node.name).toLowerCase();
        if (THEME_FORBIDDEN_KEYWORDS.has(name)) problems.add(`Forbidden: ${property}: ${name}.`);
        else if (keywords && !insideFunction && !keywords.has(name))
          problems.add(`Forbidden: ${property}: ${name}; it may only be ${[...keywords].join(', ')}.`);
        break;
      }
      case 'Number':
      case 'Percentage':
        break;
      case 'Dimension': {
        const cap = THEME_LENGTH_CAPS.get(property);
        const unit = String(node.unit).toLowerCase();
        const px =
          unit === 'px' ? Number(node.value) : unit === 'em' || unit === 'rem' ? Number(node.value) * 16 : null;
        if (cap !== undefined && (px === null || Math.abs(px) > cap))
          problems.add(`Forbidden: ${property}: ${node.value}${node.unit}; at most ${cap}px, in px, em or rem.`);
        break;
      }
      case 'Hash':
      case 'Operator':
        break;
      case 'String':
        if (property === 'content') {
          const added = [...String(node.value)].filter((character) => !THEME_CONTENT_SYMBOLS.has(character));
          if (added.length)
            problems.add(
              `Forbidden: content: "${String(node.value).slice(0, 40)}" adds text ("${added.slice(0, 8).join('')}"); content may only be "" or the symbols ${[...THEME_CONTENT_SYMBOLS].join('')}.`
            );
        } else if (property !== 'font-family' && property !== 'font')
          problems.add(
            `Forbidden: a quoted string in ${property}; strings are allowed only in font-family and a content of symbols.`
          );
        break;
      case 'Function': {
        const name = String(node.name).toLowerCase();
        if (keywords) problems.add(`Forbidden: ${name}() in ${property}; it may only be ${[...keywords].join(', ')}.`);
        else if (!THEME_FUNCTIONS.has(name) || property === 'content')
          problems.add(
            `Forbidden: ${name}() in ${property}; use only colours, gradients, var(), calc(), min(), max() and clamp().`
          );
        else valueProblems(property, node, problems, true);
        break;
      }
      case 'Parentheses':
      case 'Value':
        valueProblems(property, node, problems, true);
        break;
      default:
        problems.add(`Forbidden: ${node.type === 'Url' ? 'url()' : `a value part (${node.type})`} in ${property}.`);
    }
  }
}

function declarationProblems(declaration: CssNode, problems: Set<string>): void {
  const property = String(declaration.property).toLowerCase();
  const custom = property.startsWith('--');
  if (!custom && !THEME_PROPERTIES.has(property)) {
    problems.add(`Forbidden: the property "${property}"; use only the visual properties the rules list.`);
    return;
  }
  const value = declaration.value as CssNode;
  if (value.type !== 'Value') {
    problems.add(`Forbidden: the value of ${property} could not be read.`);
    return;
  }
  valueProblems(custom ? '--custom' : property, value, problems);
}

/** A mark that says the opposite of the state its rule selects: a tick on a wrong answer, a cross on a right one. */
function markProblems(selector: string, declaration: CssNode, problems: Set<string>): void {
  if (String(declaration.property).toLowerCase() !== 'content' || !selector.includes('data-correct')) return;
  if (/:not\([^)]*data-correct/.test(selector)) {
    problems.add('Forbidden: content under :not([data-correct…]); mark a checked answer by its own state.');
    return;
  }
  const either = /\[data-correct\]/.test(selector);
  const right = either || /\[data-correct=["']?true["']?\]/.test(selector);
  const wrong = either || /\[data-correct=["']?false["']?\]/.test(selector);
  const marks = csstree.generate(declaration.value as CssNode);
  const lie = [...marks].find(
    (character) => (wrong && THEME_RIGHT_MARKS.has(character)) || (right && THEME_WRONG_MARKS.has(character))
  );
  if (lie)
    problems.add(
      `Forbidden: the mark "${lie}" on ${selector.slice(0, 60)}; ${[...THEME_RIGHT_MARKS].join('')} only on [data-correct=true] and ${[...THEME_WRONG_MARKS].join('')} only on [data-correct=false].`
    );
}

function ruleProblems(rule: CssNode, problems: Set<string>): number {
  const prelude = rule.prelude as CssNode;
  if (prelude.type !== 'SelectorList') problems.add('Forbidden: a selector that could not be read.');
  else for (const selector of nodesOf(prelude)) selectorProblems(selector, problems);
  const declarations = nodesOf(rule.block);
  const selectorText = csstree.generate(prelude);
  for (const node of declarations) {
    if (node.type !== 'Declaration') problems.add('Forbidden: a rule nested inside another rule.');
    else {
      declarationProblems(node, problems);
      markProblems(selectorText, node, problems);
    }
  }

  return declarations.length;
}

export interface TCheckedPageTheme {
  /** The stylesheet written back from what was checked: what is stored, served and run by the harness. */
  css: string;
  problems: string[];
  /** The widths, in px, at which the theme's media queries change the page. */
  breakpoints: number[];
  rules: number;
  declarations: number;
}

/**
 * Checks a theme against an allow-list, before anything runs it: free, so it comes before the browser and before any
 * repair. The stylesheet is parsed (css-tree) and only style rules and `@media` rules on width or reduced motion pass,
 * with selectors of the pages' own elements, classes, attributes and states, the visual properties and value functions
 * the lists hold, and quoted strings only in `font-family` and in a `content` of symbols. What passes is written back
 * from the parsed tree, so what was checked is exactly what is stored and served.
 */
export function checkPageTheme(input: string): TCheckedPageTheme {
  const problems = new Set<string>();
  const bytes = new TextEncoder().encode(input).length;
  if (!input.trim()) problems.add('The theme is empty.');
  if (bytes > PAGE_THEME_MAX_BYTES)
    problems.add(`The theme is ${bytes} bytes; it must be at most ${PAGE_THEME_MAX_BYTES}. Make it smaller.`);
  if (input.includes('<')) problems.add('Forbidden: it contains "<"; return CSS only, with no HTML or style tags.');
  if (input.includes('\\')) problems.add('Forbidden: it uses a backslash escape; write characters directly.');

  const ast = csstree.parse(input, {
    context: 'stylesheet',
    parseCustomProperty: true,
    onParseError: (error: { message: string }) => problems.add(`It does not parse as CSS: ${error.message}.`)
  });
  const breakpoints = new Set<number>();
  let rules = 0;
  let declarations = 0;
  for (const node of nodesOf(ast)) {
    if (node.type === 'Rule') {
      rules += 1;
      declarations += ruleProblems(node, problems);
      continue;
    }
    if (node.type !== 'Atrule' || String(node.name).toLowerCase() !== 'media' || !node.prelude || !node.block) {
      problems.add(
        `Forbidden: ${node.type === 'Atrule' ? `the at-rule @${node.name}` : 'something that is not a rule'}; use only style rules and @media on width.`
      );
      continue;
    }
    const query = csstree.generate(node.prelude).replace(/\s+/g, ' ').toLowerCase();
    if (!THEME_MEDIA.test(query)) {
      problems.add(
        `Forbidden: @media ${query.slice(0, 60)}; media queries may test only min-width or max-width in px, or prefers-reduced-motion (the pages are light only).`
      );
      continue;
    }
    for (const match of query.matchAll(/(min|max)-width:(\d+(?:\.\d+)?)px/g))
      breakpoints.add(match[1] === 'min' ? Number(match[2]) : Number(match[2]) + 1);
    for (const inner of nodesOf(node.block)) {
      if (inner.type !== 'Rule') problems.add('Forbidden: anything but style rules inside @media.');
      else {
        rules += 1;
        declarations += ruleProblems(inner, problems);
      }
    }
  }
  if (breakpoints.size > THEME_MAX_BREAKPOINTS)
    problems.add(`Its media queries use ${breakpoints.size} widths; use at most ${THEME_MAX_BREAKPOINTS}.`);

  return {
    css: problems.size ? '' : csstree.generate(ast),
    problems: [...problems],
    breakpoints: [...breakpoints].sort((left, right) => left - right),
    rules,
    declarations
  };
}

/** The markup each kind renders, as the theme request shows it: class names and states, no design. */
const MARKUP = `Every page: <main class="cio-page cio-<kind>" data-page="<kind>">, white page, 320 to 1100 px wide.
Shared: h1.cio-title, p.cio-subtitle, h2.cio-heading, p.cio-label (a small heading), button.cio-btn (main) and button.cio-btn.cio-btn-alt (secondary), ul.cio-chips > li.cio-chip (key terms), ul.cio-list > li, div.cio-card.

practice (a game: match terms to meanings, then order steps)
  h1.cio-title; div.cio-bar > p (instruction) + p (round counter)
  match: div.cio-grid > div.cio-col (terms) + div.cio-col (meanings); each item button.cio-item[data-term] or button.cio-item[data-meaning] > span (text) + i.cio-tag (pair number, empty until paired); the selected term has [aria-pressed=true]
  order: p.cio-prompt; div.cio-steps > div.cio-step[data-step] > span + button.cio-move[data-move=up|down] > svg
  after a check: .cio-item and .cio-step get [data-correct=true|false]
  div.cio-foot > button.cio-btn[data-action=check|next|restart], button.cio-btn.cio-btn-alt[data-action=retry], p.cio-result

recap (slides, one at a time)
  section.cio-slide > title slide: p.cio-kicker + h1.cio-title + ul.cio-list (the sections); section slides: h2.cio-slide-title, p.cio-label, ul.cio-list, ul.cio-chips; outcomes slide: h2.cio-slide-title + ul.cio-list
  div.cio-nav > button.cio-btn.cio-btn-alt[data-action=prev], p.cio-counter, button.cio-btn[data-action=next]

reference (a lookup sheet with a filter)
  h1.cio-title, p.cio-subtitle, label.cio-filter-row > span + input.cio-filter
  section.cio-group > h2.cio-heading + div.cio-entries > div.cio-entry
    term entry: p.cio-term, p.cio-meaning, p.cio-from
    procedure entry: details.cio-proc[data-procedure] > summary > span.cio-proc-title + span.cio-from; then ol.cio-steplist > li > span.cio-step-heading + span.cio-step-body (shown when open)
    figures entry: h3 + table.cio-table (thead th, tbody th + td > span.cio-cell-label + span); below 560 px rows stack and span.cio-cell-label shows
  button.cio-btn.cio-btn-alt.cio-more[data-action=more] (each list's own "show all", when not every row of a long list fits); p.cio-empty (no matches)

map (sections and lessons; selecting a lesson shows what it covers; the first is selected when it opens)
  h1.cio-title, p.cio-subtitle, p.cio-hint
  div.cio-layout (two columns from 768 px) > div.cio-sections > section.cio-map-section > h2.cio-heading + div.cio-nodes > button.cio-node[aria-pressed], or p.cio-node-plain for a lesson with nothing to show
  a map taller than its frame is an accordion (always below 768 px, wider only when the open map does not fit): h2.cio-heading > button.cio-section-toggle[aria-expanded] > span.cio-section-name + span.cio-count; only the selected lesson's section is open
  div.cio-detail.cio-card > h3, p.cio-label, ul.cio-list, ul.cio-chips: the right column from 768 px (sticky), else right under the selected lesson

dashboard (figures of one table, one measure at a time; several tables with the same measures switch by group)
  h1.cio-title; div.cio-switch > button.cio-set[aria-pressed] (groups, when several); div.cio-switch > p + button.cio-measure[aria-pressed]
  div.cio-figures > div.cio-figure > p.cio-figure-label + p.cio-figure-value + svg.cio-track > rect.cio-track-bg + rect.cio-fill

${KIT_MARKUP}`;

/** The stable instructions of a theme request: the same for every organisation, so every build reads them from cache. */
export const PAGE_THEME_SYSTEM = `You design the look of the interactive pages of one company's online course by writing ONE CSS stylesheet (a theme). Code builds every page's HTML and script; your theme loads after the base stylesheet below and restyles it. You never see or write any page text.

## Where the pages run
An iframe with sandbox="${HTML_PAGE_SANDBOX}" and no network: nothing can be loaded. 320 to 1100 px wide. White page background, light theme only.

## The pages (the class names you style; keep every one working)
${MARKUP}

## The base stylesheet, already loaded before yours
${ALL_BASE_CSS}
Its custom properties (--cio-accent, --cio-on-accent, --cio-ink, --cio-muted, --cio-line, --cio-edge, --cio-soft, --cio-surface, --cio-ok, --cio-ok-bg, --cio-bad, --cio-bad-bg, --cio-radius, --cio-font) restyle everything at once; then restyle any class.

## Rules an automatic test checks on every page kind with your theme
- Never hide, cover or disable anything: no display:none, visibility:hidden, opacity:0, pointer-events:none or overlays on page content or controls. Every button stays visible, clickable and at least 24 x 24 px (aim for 44 px high); nothing overlaps.
- Every button and input keeps a clear :focus-visible style (an outline or ring) unlike its normal look.
- Text contrast at least 4.5:1 against the solid colour behind it, in every state (selected, pressed, correct, wrong, buttons). No text on gradients, images or translucent colours.
- The filter field, every number field (.cio-num) and every unselected switch or choice button (.cio-measure, .cio-set, .cio-choice) need a border or fill of at least 3:1 against the colour around them, so their edges show.
- Nothing scrolls sideways at 320 px; no fixed widths or heights on text; long words wrap; text is never clipped. Below 560 px, keep one column.
- Right-to-left pages must mirror: use logical properties (margin-inline-start, padding-inline, inset-inline, text-align: start).
- No text of your own: content: may only be "" or a space and these marks: ${[...THEME_CONTENT_SYMBOLS].join('').trim()}. Nothing else, in any script or glyph.
- Feedback keeps its meaning: after a check a right answer is green and a wrong one red (the base --cio-ok and --cio-bad families). Restyle their shade, border and shape; never swap them or move them to another hue. ${[...THEME_RIGHT_MARKS].join('')} only on [data-correct=true], ${[...THEME_WRONG_MARKS].join('')} only on [data-correct=false].
- Every text stays painted: nothing of another element (a wide outline, a spread shadow, an overlay) may cover it.

## What a theme may contain (anything else is refused before the test)
- Style rules, and @media rules that test only (min-width: Npx) or (max-width: Npx), at most ${THEME_MAX_BREAKPOINTS} widths, or (prefers-reduced-motion: reduce). No other at-rules, no nesting, no "<" or backslash escapes. At most ${PAGE_THEME_MAX_BYTES} bytes.
- Selectors: the pages' classes above, their elements, their data-* and aria-* attributes (present, or = a value; data-term, data-meaning, data-step and data-paired by presence only), *, :hover, :focus, :focus-visible, :focus-within, :active, :disabled, :root, :empty, :first-child, :last-child, :only-child, :first-of-type, :last-of-type, :nth-child(), :nth-of-type(), :not(), :is(), :where(), ::before, ::after, ::marker, ::placeholder. No ids.
- Properties: ${[...THEME_PROPERTIES.keys()].join(', ')}, and custom properties (--name). display may only be block, inline, inline-block, flex, inline-flex, grid, inline-grid or flow-root; flex-direction row or column; flex-wrap nowrap or wrap; list-style-type none, disc, circle or square. No position, transform, order, filter, clip-path, mask, direction or animation.
- Values: keywords, numbers, lengths, percentages, #colours and the functions ${[...THEME_FUNCTIONS].join(', ')}. Quoted strings only in font-family and in content (the marks above). outline, outline-width, outline-offset, letter-spacing and word-spacing at most 8px, text-shadow 24px, box-shadow 64px, in px, em or rem. System font stacks only; no url() or images.

## Design
Make the look distinctive for the product you are given and consistent across every page kind: colour, shapes, borders, spacing, type scale, shadows and the style of feedback are yours, built around its accent colour (darker or lighter shades where contrast needs them). Calm and readable; no animation longer than 200 ms.

Return the stylesheet in the css field. Keep it compact.`;

/**
 * Design directions a theme starts from, one picked per brand by code: given only a colour and a name, a model draws
 * the same look for everyone, so the direction is what makes two organisations' pages look different.
 */
export const PAGE_THEME_DIRECTIONS = [
  'Soft cards: rounded 16 px cards with a gentle shadow and generous spacing, pill-shaped buttons, a light tint of the accent behind selected items.',
  'Crisp ledger: square corners, items separated by hairline rules instead of boxes, compact type, the accent on rules, markers and the main button.',
  'Bold tiles: strong headings, items as tiles with a thick accent bar on their leading edge, chunky buttons.',
  'Notebook: panels tinted with a very light shade of the accent, items as index-card rows, a ruled gutter feel.',
  'Timeline and chips: rounded chips, cards with a thin accent line down their leading edge, dots as markers.',
  'Outlined minimal: thin outlines and a lot of white space, the accent only on selection, feedback and the main button, labels in small capitals.'
] as const;

/** The index in `PAGE_THEME_DIRECTIONS` of the direction a brand's theme starts from. */
export function pageThemeDirection(tokens: TPageBrandTokens): number {
  return Number.parseInt(pageTokensHash(tokens), 16) % PAGE_THEME_DIRECTIONS.length;
}

/** The part of a theme request that varies: the organisation's brand, after the cached instructions. */
export function pageThemeBrief(tokens: TPageBrandTokens): string {
  return [
    'Write the theme for this product.',
    `Product: ${tokens.productName}`,
    `What it does: ${tokens.summary}`,
    `Accent colour: ${tokens.accent}`,
    `Design direction: ${PAGE_THEME_DIRECTIONS[pageThemeDirection(tokens)]} Make it your own for this product.`
  ].join('\n');
}

function pageThemeRepair(css: string, problems: string[]): string {
  return [
    'Your theme failed these checks:',
    ...problems.map((problem) => `- ${problem}`),
    '',
    'Fix every one and return the whole corrected stylesheet. It was:',
    css
  ].join('\n');
}

/**
 * The brand a theme is designed from: the organisation's colour (a preset's, its own hex colour, else the blue
 * preset's), its name, and what its site's title says it does.
 */
export function pageBrandTokens(input: {
  colour: string | null;
  productName: string;
  siteTitle: string | null;
}): TPageBrandTokens {
  const clip = (text: string, length: number) =>
    text.length <= length ? text : `${text.slice(0, length - 1).trimEnd()}…`;
  const colour = ONBOARDING_BRAND_PRESET_HEX[input.colour as keyof typeof ONBOARDING_BRAND_PRESET_HEX] ?? input.colour;

  return {
    accent: colour && /^#[0-9a-f]{6}$/i.test(colour) ? colour.toLowerCase() : ONBOARDING_BRAND_PRESET_HEX.blue,
    productName: clip(input.productName.trim(), 80),
    summary: clip((input.siteTitle ?? input.productName).trim(), 200)
  };
}

/** A stable hash of what a theme is designed from, so a later build reuses a theme only for the same brand. */
export function pageTokensHash(tokens: TPageBrandTokens): string {
  const value = JSON.stringify([
    PAGE_CONTRACT_VERSION,
    tokens.accent.toLowerCase(),
    tokens.productName,
    tokens.summary
  ]);
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  hash ^= hash >>> 16;

  return (hash >>> 0).toString(16).padStart(8, '0');
}

const ZThemeAnswer = z.object({ css: z.string() });
export const PAGE_THEME_MAX_REPAIRS = 2;

export interface TPageThemeAttempt {
  problems: string[];
  /** Whether the harness ran: it does only once the static rules pass. */
  harnessed: boolean;
}

/**
 * Designs a theme for the brand and verifies it: the static rules first (free), then the harness on every page kind,
 * and up to `PAGE_THEME_MAX_REPAIRS` repairs that send the stylesheet and its problems only. The theme is null when
 * none passed or a request failed; the caller then uses `DEFAULT_PAGE_THEME`.
 */
export async function designPageTheme(
  client: LlmClient,
  tokens: TPageBrandTokens,
  verify: TVerifyPageTheme,
  signal?: AbortSignal
): Promise<{ theme: TPageTheme | null; attempts: TPageThemeAttempt[]; last: string | null; error?: string }> {
  const attempts: TPageThemeAttempt[] = [];
  let css: string | null = null;

  try {
    for (let request = 0; request <= PAGE_THEME_MAX_REPAIRS; request += 1) {
      const previous = attempts.at(-1);
      const answer: { css: string } | null = await client
        .structured({
          role: 'pageTheme',
          system: PAGE_THEME_SYSTEM,
          content: [
            { type: 'text', text: css && previous ? pageThemeRepair(css, previous.problems) : pageThemeBrief(tokens) }
          ],
          schema: ZThemeAnswer,
          signal
        })
        .catch((error: unknown) => {
          if (error instanceof ModelTruncatedError) return null;
          throw error;
        });
      if (!answer) {
        attempts.push({ problems: ['The answer hit the output limit before it finished.'], harnessed: false });
        continue;
      }
      css = answer.css.trim();
      const checked = checkPageTheme(css);
      if (checked.problems.length) {
        attempts.push({ problems: checked.problems, harnessed: false });
        continue;
      }

      const stylesheet = checked.css;
      const report = await verify(stylesheet, signal);
      attempts.push({ problems: report.problems, harnessed: true });
      if (!report.ok) continue;

      return {
        theme: {
          contractVersion: PAGE_CONTRACT_VERSION,
          tokensHash: pageTokensHash(tokens),
          css: stylesheet,
          heights: report.heights,
          model: client.modelFor('pageTheme').model,
          attempts: attempts.length,
          direction: pageThemeDirection(tokens)
        },
        attempts,
        last: stylesheet
      };
    }
  } catch (error) {
    return { theme: null, attempts, last: css, error: error instanceof Error ? error.message : String(error) };
  }

  return { theme: null, attempts, last: css };
}

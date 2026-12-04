import {
  textHtml,
  visualPageKind,
  type CatalogueBlock,
  type CataloguePages,
  type CatalogueTable,
  type LearningPackage,
  type LessonBlock,
  type PackageCourse,
  type PackageLabels,
  type PackageLesson,
  type PageLabels,
  type QuizQuestion
} from '@cio/course-builder';
import {
  BLOCK_TYPES,
  COURSE_BUILDER_BLOCKS,
  getBlockAgentAuthoring,
  isAgentImageUrl,
  isBlockType,
  parseBlockData,
  type TBlockDataByType,
  type TBlockType,
  type TCourseBuilderBlockPolicy,
  type TCourseBuilderNativeBlockType,
  type TCourseBuilderPageKind
} from '@cio/utils/validation/block';
import { QUESTION_TYPE } from '@cio/utils/validation/constants';
import { z } from 'zod';
import {
  ZCourseImportDraftLessonLanguage,
  ZCourseImportDraftPayloadWithBlocks,
  type TBlockDraft,
  type TCourseImportDraftBlock,
  type TCourseImportDraftWarning,
  type TCourseImportDraftExercise,
  type TCourseImportDraftExerciseQuestion,
  type TCourseImportDraftPayloadWithBlocks,
  type TCourseImportDraftSection,
  type TCourseImportDraftLessonWithBlocks
} from '@cio/utils/validation';

import {
  DEFAULT_PAGE_LABELS,
  DEFAULT_PAGE_THEME,
  fitHtmlPage,
  PageTooTallError,
  PAGE_CONTRACT_VERSION,
  PAGE_MAX_BYTES,
  ZPageContent,
  ZPageData,
  ZPageInput,
  type TPageInput,
  type TPageKind,
  type TPageThemeStyle
} from './html-pages';
import { KIT_PAGE_KINDS, visualPageContent, type TKitPageKind } from './html-page-kit';

export { ENGLISH_PACKAGE_LABELS } from '@cio/course-builder';
export type { LearningPackage, PackageCourse, QuizQuestion } from '@cio/course-builder';

const SUPPORTED_LOCALES: readonly string[] = ZCourseImportDraftLessonLanguage.shape.locale.options;

const VIDEO_TYPES = new Map<string, 'youtube' | 'vimeo'>([
  ['youtube', 'youtube'],
  ['vimeo', 'vimeo']
]);

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Lesson bodies start at h3 in a ClassroomIO lesson; a generated h1 or h2 would break the reader's outline. */
function demoteHeadings(html: string): string {
  return html.replace(/<(\/?)h([12])\b/gi, '<$1h3');
}

function fill(template: string, values: Record<string, string>): string {
  return Object.entries(values).reduce((text, [key, value]) => text.replaceAll(`{${key}}`, () => value), template);
}

const PAGE_PURPOSE = [
  'A whole page code assembles from verified items: a matching game, a recap deck, a quick reference and a',
  "map a course, placed by code; and a dashboard of one source table's figures, offered ready made in place of charts."
].join(' ');

const RIGHT_TO_LEFT_LANGUAGES = new Set(['ar', 'fa', 'he', 'ur']);

/** The longest table caption a dashboard takes as its title; a longer one is prose, so the lesson's title is used. */
const DASHBOARD_TITLE_MAX = 60;

/** A figure as the page shows it: the number in its unit form, a currency sign before it and other units after it. */
function shownFigure(value: number, unit: string): string {
  const number = String(value);
  if (!unit) return number;

  return /^\p{Sc}+$/u.test(unit) ? `${unit}${number}` : unit === '%' ? `${number}%` : `${number} ${unit}`;
}

/** The input builders of the page kinds the html policy lists. */
function pageBuilders(kinds: readonly TCourseBuilderPageKind[]): CataloguePages {
  const builders: Required<Omit<CataloguePages, 'visual'>> = {
    practice: (rounds) => {
      let pair = 0;

      return {
        kind: 'practice',
        rounds: rounds.map((round) => ({ pairs: round.map((entry) => ({ id: `p${(pair += 1)}`, ...entry })) }))
      };
    },
    recap: (recap) => ({ kind: 'recap', sections: recap.sections, outcomes: recap.outcomes }),
    reference: (reference) => ({
      kind: 'reference',
      terms: reference.terms,
      procedures: reference.procedures.map((procedure, index) => ({ id: `r${index + 1}`, ...procedure })),
      tables: reference.tables.map((table) => ({
        caption: table.caption,
        label: table.label,
        columns: table.columns.map((column) => column.measure),
        rows: table.rows.map((row) => ({
          label: row.label,
          values: row.values.map((value, index) => shownFigure(value, table.columns[index]?.unit ?? ''))
        }))
      }))
    }),
    map: (map) => ({
      kind: 'map',
      sections: map.sections.map((section, sectionIndex) => ({
        title: section.title,
        lessons: section.lessons.map((lesson, lessonIndex) => ({
          id: `s${sectionIndex + 1}l${lessonIndex + 1}`,
          ...lesson
        }))
      }))
    }),
    dashboard: (groups) => {
      const [first] = groups;
      const caption = first?.caption.trim() ?? '';
      const input = {
        kind: 'dashboard',
        ...(groups.length === 1 && caption && caption.length <= DASHBOARD_TITLE_MAX && { title: caption }),
        groups: groups.map((group, index) => ({
          id: `g${index + 1}`,
          ...(groups.length > 1 && { name: group.caption.trim() }),
          rows: group.rows.map((row) => row.label),
          measures: group.columns.map((column, measure) => ({
            id: `m${measure + 1}`,
            name: column.measure,
            values: group.rows.map((row) => row.values[measure]),
            shown: group.rows.map((row) => shownFigure(row.values[measure], column.unit))
          }))
        }))
      };

      return ZPageContent.dashboard.safeParse(input).success ? input : null;
    }
  };
  const visualKinds = kinds.filter(isKitPage);

  return {
    ...Object.fromEntries(
      kinds.flatMap((kind) => (kind in builders ? [[kind, builders[kind as keyof typeof builders]]] : []))
    ),
    ...(visualKinds.length && {
      visual: (visual, lesson) =>
        visualKinds.includes(visualPageKind(visual)) ? visualPageContent(visual, lesson) : null
    })
  };
}

/** Whether a page kind is one of the visual kit's, each built from one lesson's checked visual. */
function isKitPage(kind: TPageKind): kind is TKitPageKind {
  return KIT_PAGE_KINDS.some((kit) => kit === kind);
}

export function isPage(blockType: string): boolean {
  return isBlockType(blockType) && COURSE_BUILDER_BLOCKS[blockType].via === 'page';
}

/** Whether a course of the package shows a page, so its export needs the organisation's page theme. */
export function packageCourseHasPages(pkg: LearningPackage, courseKey: string): boolean {
  return !!pkg.courses
    .find((course) => course.key === courseKey)
    ?.sections.some((section) =>
      section.lessons.some((lesson) => lesson.blocks.some((block) => block.type === 'block' && isPage(block.blockType)))
    );
}

/** `COURSE_BUILDER_BLOCKS` read through the policy type, so the code handles every check a policy can name. */
const BLOCK_POLICIES: Readonly<Record<TBlockType, TCourseBuilderBlockPolicy>> = COURSE_BUILDER_BLOCKS;

/**
 * The block types the course builder may make beyond its own lesson blocks: those `COURSE_BUILDER_BLOCKS` writes through
 * the catalogue, each with its purpose and, for the writer, the builder's rule for it, its input as JSON Schema, a check
 * of an input against the assistant's input schema and the stored data schema, and who writes it: the writer, checked
 * by `check`, or the quiz stage, which builds the input from a verified question or term pairs.
 */
export function courseBuilderBlockCatalogue(): CatalogueBlock[] {
  return BLOCK_TYPES.flatMap((type): CatalogueBlock[] => {
    const policy = BLOCK_POLICIES[type];
    if (policy.via === 'page') {
      return [
        {
          type,
          purpose: PAGE_PURPOSE,
          inputSchema: z.toJSONSchema(ZPageInput, { unrepresentable: 'any' }) as Record<string, unknown>,
          validate: (input) => {
            const parsed = ZPageInput.safeParse(input);

            return parsed.success
              ? []
              : parsed.error.issues.map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`);
          },
          by: 'page',
          check: 'figures',
          pages: pageBuilders(
            Object.values(policy.templates).flatMap((template) => (template.via === 'page' ? template.kinds : []))
          )
        }
      ];
    }

    const agent = getBlockAgentAuthoring(type);
    if (policy.via !== 'catalogue' || !agent) return [];

    const validate = (input: Record<string, unknown>) => {
      const parsed = agent.inputSchema.safeParse(input);
      if (!parsed.success)
        return parsed.error.issues.map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`);

      return catalogueBlockData(type, input) ? [] : ['the block data is not valid'];
    };
    const fields = {
      type,
      inputSchema: z.toJSONSchema(agent.inputSchema, { unrepresentable: 'any' }) as Record<string, unknown>,
      validate
    };
    if (policy.by === 'quiz') {
      const entry = { ...fields, purpose: agent.purpose, by: 'quiz' as const };

      return policy.from === 'question'
        ? [{ ...entry, from: 'question', fromQuestion: (question) => policy.fromQuestion(question) }]
        : [{ ...entry, from: 'pairs', fromPairs: (pairs) => policy.fromPairs(pairs) }];
    }

    const fromTable = policy.fromTable;
    const writerFields = {
      ...fields,
      purpose: [agent.purpose, policy.rule].filter(Boolean).join(' '),
      by: 'writer' as const,
      ...(fromTable && {
        fromTable: (table: CatalogueTable) => {
          const input = fromTable(table) as Record<string, unknown> | null;

          return input && !validate(input).length ? input : null;
        }
      }),
      ...(policy.withItemImage && {
        withItemImage: (input: Record<string, unknown>, index: number, image: { url: string; alt: string }) => {
          const parsed = agent.inputSchema.safeParse(input);

          return parsed.success ? policy.withItemImage!(parsed.data, index, image) : input;
        }
      }),
      ...(policy.procedure && {
        procedure: (input: Record<string, unknown>) => {
          const parsed = agent.inputSchema.safeParse(input);

          return parsed.success ? policy.procedure!(parsed.data) : null;
        }
      })
    };
    if (policy.check === 'claims') return [{ ...writerFields, check: 'claims' }];

    const figures = policy.figures;

    return [
      {
        ...writerFields,
        check: 'figures',
        ...(figures && {
          figures: (input: Record<string, unknown>, cited: { unit: string; text: string }) => {
            const parsed = agent.inputSchema.safeParse(input);

            return parsed.success ? figures(parsed.data, cited) : [];
          }
        })
      }
    ];
  });
}

/** The stored data of a catalogued lesson block, or null when its type is not catalogued or its input is not valid. */
function catalogueBlockData(blockType: string, input: Record<string, unknown>): Record<string, unknown> | null {
  if (!isBlockType(blockType) || COURSE_BUILDER_BLOCKS[blockType].via !== 'catalogue') return null;

  const agent = getBlockAgentAuthoring(blockType);
  const parsed = agent?.inputSchema.safeParse(input);
  if (!agent || !parsed?.success) return null;

  return parseBlockData(blockType, agent.fromInput(parsed.data, null));
}

/**
 * The stored data of a catalogued lesson block with the screenshots shown on its items, through its policy's
 * `withItemImage`, and the screenshots that were actually applied. A screenshot that is not https is left out, and
 * the block without its screenshots is used when they make its data invalid; null when the block itself is not valid,
 * before any screenshot is applied.
 */
function catalogueBlockDataWithImages(block: Extract<LessonBlock, { type: 'block' }>): {
  data: Record<string, unknown>;
  images: Array<{ url: string; alt: string }>;
} | null {
  const baseData = catalogueBlockData(block.blockType, block.input);
  if (!baseData) return null;

  const policy = isBlockType(block.blockType) ? BLOCK_POLICIES[block.blockType] : null;
  const withItemImage = policy?.via === 'catalogue' && policy.by === 'writer' ? policy.withItemImage : undefined;
  const images = (block.images ?? []).filter((image) => isAgentImageUrl(image.url));
  const parsedInput = getBlockAgentAuthoring(block.blockType)?.inputSchema.safeParse(block.input);
  if (!withItemImage || !images.length || !parsedInput?.success) return { data: baseData, images: [] };

  const accepted: Array<{ url: string; alt: string }> = [];
  const input = images.reduce(
    (shown, image) => {
      const next = withItemImage(shown, image.item, { url: image.url, alt: image.alt });
      if (JSON.stringify(next) !== JSON.stringify(shown)) accepted.push({ url: image.url, alt: image.alt });

      return next;
    },
    parsedInput.data as Record<string, unknown>
  );

  return { data: catalogueBlockData(block.blockType, input) ?? baseData, images: accepted };
}

interface PageContext {
  sectionTitle: string;
  lessonTitle: string;
  courseTitle: string;
  lang: string;
  labels: PageLabels;
  theme: TPageThemeStyle;
  /** The course's lesson titles in course order. */
  lessonOrder: readonly string[];
}

/**
 * The title a page shows: its label's for the matching game, its table's short caption (else its lesson's) for a
 * dashboard, its lesson's for a visual, else the course's.
 */
function pageTitle(input: TPageInput, page: PageContext): string {
  if (input.kind === 'practice') return page.labels.practice.title;
  if (input.kind === 'dashboard') return input.title ?? page.lessonTitle;
  if (isKitPage(input.kind)) return page.lessonTitle;

  return page.courseTitle;
}

/**
 * The draft of a page: its input with its title, in the package's language with its kind's labels, compiled with the
 * theme (`fitHtmlPage`, which leaves out the last entries of a page that grows with its course, with a warning), or
 * with the default theme, with a warning, when the theme makes it too large; null, with a `page-dropped` warning,
 * when it is not valid page data or is too large even so.
 */
function pageDraft(
  block: Extract<LessonBlock, { type: 'block' }>,
  page: PageContext,
  warnings: TCourseImportDraftWarning[]
): TCourseImportDraftBlock | null {
  const dropped = (kind: string, reason: string) => {
    warnings.push({
      code: 'page-dropped',
      message: `Dropped the ${kind} page of lesson "${page.lessonTitle}", because ${reason}`,
      severity: 'warning',
      blockType: `${block.blockType}:${kind}`
    });
    return null;
  };
  const input = ZPageInput.safeParse(block.input);
  if (!input.success) {
    const kind = (block.input as { kind?: unknown }).kind;
    return dropped(typeof kind === 'string' ? kind : 'unknown', 'its data is not valid for a page');
  }

  const kind = input.data.kind;
  const title = pageTitle(input.data, page).slice(0, 200);
  const data = ZPageData.safeParse({
    ...input.data,
    version: PAGE_CONTRACT_VERSION,
    lang: page.lang,
    dir: RIGHT_TO_LEFT_LANGUAGES.has(page.lang.split('-')[0].toLowerCase()) ? 'rtl' : 'ltr',
    title,
    labels: page.labels[kind] ?? DEFAULT_PAGE_LABELS[kind]
  });
  if (!data.success) return dropped(kind, 'its data is not valid for a page');

  const name = kind === 'dashboard' || isKitPage(kind) ? title : page.labels[kind].title;
  let failure: unknown = null;
  for (const theme of new Set([page.theme, DEFAULT_PAGE_THEME])) {
    try {
      const compiled = fitHtmlPage(data.data, theme, page.lessonOrder);
      if (compiled.left) {
        warnings.push({
          code: 'page-entries-left-out',
          message: `Left out the last ${compiled.left} of ${compiled.total} entries of the ${kind} page of lesson "${page.lessonTitle}", so it stays within ${PAGE_MAX_BYTES} bytes`,
          severity: 'info',
          blockType: `${block.blockType}:${kind}`,
          entriesLeftOut: compiled.left
        });
      }
      if (theme !== page.theme) {
        warnings.push({
          code: 'page-default-theme',
          message: `Showed the ${kind} page of section "${page.sectionTitle}" with the default theme, because the organisation's theme made it too large or failed its checks`,
          severity: 'warning'
        });
      }

      return { type: 'html', page: { name, html: compiled.html, height: compiled.height } };
    } catch (error) {
      failure = error;
      continue;
    }
  }

  return dropped(
    kind,
    failure instanceof PageTooTallError
      ? `it is taller than its frame, which a ${kind} page cannot fold`
      : `it does not compile within ${PAGE_MAX_BYTES} bytes`
  );
}

/** The draft of a block the course builder's own lesson blocks become, or null when its data is not valid. */
function nativeDraft<T extends TCourseBuilderNativeBlockType>(
  type: T,
  data: TBlockDataByType[T],
  content?: string
): TBlockDraft | null {
  const parsed = parseBlockData(type, data);

  return parsed ? ({ type, data: parsed, ...(content === undefined ? {} : { content }) } as TBlockDraft) : null;
}

function blockHtml(block: LessonBlock, labels: PackageLabels): string {
  switch (block.type) {
    case 'text':
      return demoteHeadings(block.html);
    case 'block': {
      const accepted = catalogueBlockDataWithImages(block);
      if (!accepted) return '';

      const images = accepted.images.map(
        (image) => `<figure><img src="${escapeHtml(image.url)}" alt="${escapeHtml(image.alt)}"></figure>`
      );

      return [textHtml(block), ...images].join('');
    }
    case 'callout': {
      const label = escapeHtml(labels[block.tone]);

      return `<blockquote><p><strong>${label}</strong></p>${demoteHeadings(block.html)}</blockquote>`;
    }
    case 'image': {
      if (!isSecureImageUrl(block.url)) return '';

      const alt = escapeHtml(block.alt);
      const caption = block.alt ? `<figcaption>${alt}</figcaption>` : '';

      return `<figure><img src="${escapeHtml(block.url)}" alt="${alt}">${caption}</figure>`;
    }
    case 'video':
      return '';
  }
}

function sourceParagraph(sourceUrls: string[], labels: PackageLabels): string {
  const links = sourceUrls.map((url) => `<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`).join(', ');

  return `<p><strong>${escapeHtml(labels.source)}:</strong> ${links}</p>`;
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** An image URL a dashboard served over https can show: https, or a loopback address in local development. */
function isSecureImageUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:') return true;

    // Browsers treat loopback http as potentially trustworthy, so it is not blocked as mixed content.
    return url.protocol === 'http:' && (LOOPBACK_HOSTS.has(url.hostname) || url.hostname.endsWith('.localhost'));
  } catch {
    return false;
  }
}

/** The block type each of the course builder's own lesson blocks becomes, each one `COURSE_BUILDER_BLOCKS` keeps native. */
const NATIVE_BLOCK_TYPES = {
  text: 'note',
  callout: 'note',
  image: 'image',
  video: 'video'
} as const satisfies Record<Exclude<LessonBlock['type'], 'block'>, TCourseBuilderNativeBlockType>;

/**
 * A lesson as ordered import blocks: runs of text and callouts become note blocks, an image or a video is a block of
 * its own where the text puts it, a catalogued block becomes a block of its type through its assistant contract, and
 * the lesson's sources close it as a note of their own, so the list can later be rendered from the stored references
 * and the block dropped. Every block's data passes `parseBlockData` first. An image the dashboard could not load over
 * https is left out, and so is a block whose data is not valid, each with a warning.
 */
function lessonBlocks(
  lesson: PackageLesson,
  labels: PackageLabels,
  warnings: TCourseImportDraftWarning[],
  page: PageContext
): TCourseImportDraftBlock[] {
  const blocks: TCourseImportDraftBlock[] = [];
  const seenVideos = new Set<string>();
  let noteHtml: string[] = [];

  const push = (draft: TCourseImportDraftBlock | null, blockType: string) => {
    if (draft) {
      blocks.push(draft);
      return;
    }

    warnings.push({
      code: 'lesson-block-dropped',
      message: `Dropped a ${blockType} block of lesson "${lesson.title}", because its content is not valid for that block type`,
      severity: 'warning',
      blockType
    });
  };
  const flushNote = () => {
    if (noteHtml.length) push(nativeDraft(NATIVE_BLOCK_TYPES.text, {}, noteHtml.join('\n')), NATIVE_BLOCK_TYPES.text);
    noteHtml = [];
  };

  for (const block of lesson.blocks) {
    if (block.type === 'text' || block.type === 'callout') {
      noteHtml.push(blockHtml(block, labels));
      continue;
    }

    if (block.type === 'block' && isPage(block.blockType)) {
      const draft = pageDraft(block, page, warnings);
      if (draft) {
        flushNote();
        blocks.push(draft);
      }
      continue;
    }

    if (block.type === 'block') {
      const accepted = catalogueBlockDataWithImages(block);
      if (accepted) flushNote();
      push(accepted && ({ type: block.blockType, data: accepted.data } as TBlockDraft), block.blockType);
      continue;
    }

    if (block.type === 'image') {
      if (!isSecureImageUrl(block.url)) {
        warnings.push({
          code: 'lesson-image-dropped',
          message: `Dropped an image of lesson "${lesson.title}", because it is not served over https: ${block.url}`,
          severity: 'warning'
        });
        continue;
      }

      flushNote();
      const alt = block.alt ? { alt: block.alt.slice(0, 300) } : {};
      const type = NATIVE_BLOCK_TYPES.image;
      push(nativeDraft(type, { url: block.url, ...alt, fit: 'contain' }), type);
      continue;
    }

    if (block.type === 'video' && !seenVideos.has(block.url)) {
      seenVideos.add(block.url);
      flushNote();
      const videoType = VIDEO_TYPES.get(block.provider.toLowerCase()) ?? 'generic';
      const type = NATIVE_BLOCK_TYPES.video;
      push(nativeDraft(type, { type: videoType, link: block.url }), type);
    }
  }

  flushNote();
  if (lesson.sourceUrls.length) {
    const type = NATIVE_BLOCK_TYPES.text;
    push(nativeDraft(type, {}, sourceParagraph(lesson.sourceUrls, labels)), type);
  }

  return blocks;
}

/** The flat HTML body of the lesson, the fallback for readers of the draft that do not know blocks. */
function lessonHtml(lesson: PackageLesson, labels: PackageLabels): string {
  const body = lesson.blocks
    .map((block) => blockHtml(block, labels))
    .filter(Boolean)
    .join('\n');

  return `${body}\n${sourceParagraph(lesson.sourceUrls, labels)}`;
}

function lessonVideos(lesson: PackageLesson): Array<{ type: 'youtube' | 'vimeo' | 'generic'; link: string }> {
  const seen = new Set<string>();
  const videos: Array<{ type: 'youtube' | 'vimeo' | 'generic'; link: string }> = [];

  for (const block of lesson.blocks) {
    if (block.type !== 'video' || seen.has(block.url)) continue;

    seen.add(block.url);
    videos.push({ type: VIDEO_TYPES.get(block.provider.toLowerCase()) ?? 'generic', link: block.url });
  }

  return videos;
}

function questionDraft(question: QuizQuestion, order: number, warnings: TCourseImportDraftWarning[]) {
  const base = {
    question: question.prompt,
    points: question.points,
    order
  };

  switch (question.type) {
    case 'single':
      return {
        ...base,
        questionTypeId: QUESTION_TYPE.RADIO,
        options: question.options.map((option) => ({ label: option.label, isCorrect: option.correct }))
      };
    case 'multiple':
      return {
        ...base,
        questionTypeId: QUESTION_TYPE.CHECKBOX,
        options: question.options.map((option) => ({ label: option.label, isCorrect: option.correct }))
      };
    case 'true-false': {
      const answer = question.answer === true;

      return {
        ...base,
        questionTypeId: QUESTION_TYPE.TRUE_FALSE,
        settings: { correctValue: answer },
        options: [
          { label: question.options[0]?.label ?? 'True', isCorrect: answer },
          { label: question.options[1]?.label ?? 'False', isCorrect: !answer }
        ]
      };
    }
    case 'ordering':
      return {
        ...base,
        questionTypeId: QUESTION_TYPE.ORDERING,
        settings: { items: question.orderedSteps ?? [] },
        options: (question.orderedSteps ?? []).map((step) => ({ label: step, isCorrect: false }))
      };
    case 'link':
      return { ...base, questionTypeId: QUESTION_TYPE.LINK };
    case 'text':
      return { ...base, questionTypeId: QUESTION_TYPE.TEXTAREA };
    case 'matching':
      warnings.push({
        code: 'matching-question-dropped',
        message: `Dropped a matching question, because ClassroomIO has no matching question type: "${question.prompt}"`,
        severity: 'warning'
      });
      return null;
  }
}

function draftQuestions(
  questions: QuizQuestion[],
  warnings: TCourseImportDraftWarning[]
): TCourseImportDraftExerciseQuestion[] {
  const drafts: TCourseImportDraftExerciseQuestion[] = [];

  for (const question of questions) {
    const draft = questionDraft(question, drafts.length + 1, warnings);
    if (draft) drafts.push(draft as TCourseImportDraftExerciseQuestion);
  }

  return drafts;
}

function courseExercises(
  course: PackageCourse,
  labels: PackageLabels,
  topLevelStart: number,
  warnings: TCourseImportDraftWarning[]
): TCourseImportDraftExercise[] {
  const exercises: TCourseImportDraftExercise[] = [];

  for (const [index, section] of course.sections.entries()) {
    const questions = draftQuestions(section.check, warnings);
    if (!questions.length) continue;

    exercises.push({
      externalId: `s${index + 1}-check`,
      sectionExternalId: `s${index + 1}`,
      title: fill(labels.sectionCheck, { section: section.title }),
      order: 1,
      questions
    });
  }

  const finalQuiz = draftQuestions(course.finalQuiz, warnings);
  if (finalQuiz.length) {
    exercises.push({
      externalId: 'final-quiz',
      title: fill(labels.finalQuiz, { course: course.title }),
      order: topLevelStart,
      questions: finalQuiz
    });
  }

  const practice = draftQuestions(course.practiceTasks, warnings);
  if (practice.length) {
    exercises.push({
      externalId: 'practice',
      title: fill(labels.practice, { course: course.title }),
      order: topLevelStart + (finalQuiz.length ? 1 : 0),
      questions: practice
    });
  }

  return exercises;
}

/**
 * Converts one course of a learning package into the payload the ClassroomIO course importer accepts. The result is
 * validated by the importer's own schema, so a mapping mistake throws here rather than halfway through a publish.
 * Practice pages are compiled with `theme`: the organisation's verified page theme, else the default theme.
 */
export function toCourseImportDraft(
  pkg: LearningPackage,
  courseKey: string,
  theme: TPageThemeStyle = DEFAULT_PAGE_THEME
): TCourseImportDraftPayloadWithBlocks {
  const matches = pkg.courses.filter((entry) => entry.key === courseKey);
  if (!matches.length) throw new Error(`The learning package has no course "${courseKey}"`);
  if (matches.length > 1) throw new Error(`The learning package has more than one course "${courseKey}"`);

  return toCourseImportDraftEntry(pkg, matches[0], theme);
}

/** Converts one course of a package into the import draft the ClassroomIO course importer accepts. */
function toCourseImportDraftEntry(
  pkg: LearningPackage,
  course: LearningPackage['courses'][number],
  theme: TPageThemeStyle
): TCourseImportDraftPayloadWithBlocks {
  const warnings: TCourseImportDraftWarning[] = [];
  const lessonOrder = course.sections.flatMap((section) => section.lessons.map((lesson) => lesson.title));
  const locale = SUPPORTED_LOCALES.includes(pkg.locale) ? pkg.locale : 'en';
  if (locale !== pkg.locale) {
    warnings.push({
      code: 'locale-not-supported',
      message: `ClassroomIO has no "${pkg.locale}" course locale; the course is imported as English`,
      severity: 'warning'
    });
  }

  const sections: TCourseImportDraftSection[] = course.sections.map((section, index) => ({
    externalId: `s${index + 1}`,
    title: section.title,
    order: index + 1
  }));

  const lessons: TCourseImportDraftLessonWithBlocks[] = course.sections.flatMap((section, sectionIndex) =>
    section.lessons.map((lesson, lessonIndex) => {
      const videos = lessonVideos(lesson);
      const blocks = lessonBlocks(lesson, pkg.labels, warnings, {
        sectionTitle: section.title,
        lessonTitle: lesson.title,
        courseTitle: course.title,
        lang: pkg.locale,
        labels: pkg.labels.pages ?? DEFAULT_PAGE_LABELS,
        theme,
        lessonOrder
      });

      return {
        externalId: `s${sectionIndex + 1}l${lessonIndex + 1}`,
        sectionExternalId: `s${sectionIndex + 1}`,
        title: lesson.title,
        order: lessonIndex + 1,
        ...(videos.length ? { videos } : {}),
        ...(blocks.length ? { blocks } : {})
      };
    })
  );

  const lessonLanguages = course.sections.flatMap((section, sectionIndex) =>
    section.lessons.map((lesson, lessonIndex) => ({
      lessonExternalId: `s${sectionIndex + 1}l${lessonIndex + 1}`,
      locale: locale as TCourseImportDraftPayloadWithBlocks['lessonLanguages'][number]['locale'],
      content: lessonHtml(lesson, pkg.labels)
    }))
  );

  const sourceUrls = [
    ...new Set(course.sections.flatMap((section) => section.lessons.flatMap((lesson) => lesson.sourceUrls)))
  ];
  const outcomes = course.outcomes.length
    ? `\n\n${pkg.labels.outcomes}\n${course.outcomes.map((outcome) => `- ${outcome}`).join('\n')}`
    : '';

  return ZCourseImportDraftPayloadWithBlocks.parse({
    course: {
      title: course.title,
      description: `${course.description}${outcomes}`,
      type: 'SELF_PACED',
      locale
    },
    tags: [],
    sections,
    lessons,
    lessonLanguages,
    exercises: courseExercises(course, pkg.labels, sections.length + 1, warnings),
    sourceReferences: sourceUrls.map((url) => ({ type: 'website' as const, label: url })),
    warnings
  });
}

/** Converts every course in a package, one import draft each. */
export function toCourseImportDrafts(
  pkg: LearningPackage,
  theme: TPageThemeStyle = DEFAULT_PAGE_THEME
): TCourseImportDraftPayloadWithBlocks[] {
  return pkg.courses.map((course) => toCourseImportDraftEntry(pkg, course, theme));
}

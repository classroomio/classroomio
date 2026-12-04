import {
  textHtml,
  type CatalogueBlock,
  type CatalogueTable,
  type LearningPackage,
  type LessonBlock,
  type PackageCourse,
  type PackageLabels,
  type PackageLesson,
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
  type TCourseBuilderNativeBlockType
} from '@cio/utils/validation/block';
import { QUESTION_TYPE } from '@cio/utils/validation/constants';
import { z } from 'zod';
import {
  ZCourseImportDraftLessonLanguage,
  ZCourseImportDraftPayloadWithBlocks,
  type TBlockDraft,
  type TCourseImportDraftExercise,
  type TCourseImportDraftExerciseQuestion,
  type TCourseImportDraftPayloadWithBlocks,
  type TCourseImportDraftSection,
  type TCourseImportDraftLessonWithBlocks
} from '@cio/utils/validation';

export { ENGLISH_PACKAGE_LABELS } from '@cio/course-builder';
export type { LearningPackage, PackageCourse, QuizQuestion } from '@cio/course-builder';

const SUPPORTED_LOCALES: readonly string[] = ZCourseImportDraftLessonLanguage.shape.locale.options;

const VIDEO_TYPES = new Map<string, 'youtube' | 'vimeo'>([
  ['youtube', 'youtube'],
  ['vimeo', 'vimeo']
]);

interface DraftWarning {
  code: string;
  message: string;
  severity: 'info' | 'warning' | 'error';
}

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
function lessonBlocks(lesson: PackageLesson, labels: PackageLabels, warnings: DraftWarning[]): TBlockDraft[] {
  const blocks: TBlockDraft[] = [];
  const seenVideos = new Set<string>();
  let noteHtml: string[] = [];

  const push = (draft: TBlockDraft | null, blockType: string) => {
    if (draft) {
      blocks.push(draft);
      return;
    }

    warnings.push({
      code: 'lesson-block-dropped',
      message: `Dropped a ${blockType} block of lesson "${lesson.title}", because its content is not valid for that block type`,
      severity: 'warning'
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

function questionDraft(question: QuizQuestion, order: number, warnings: DraftWarning[]) {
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

function draftQuestions(questions: QuizQuestion[], warnings: DraftWarning[]): TCourseImportDraftExerciseQuestion[] {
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
  warnings: DraftWarning[]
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
 */
export function toCourseImportDraft(pkg: LearningPackage, courseKey: string): TCourseImportDraftPayloadWithBlocks {
  const matches = pkg.courses.filter((entry) => entry.key === courseKey);
  if (!matches.length) throw new Error(`The learning package has no course "${courseKey}"`);
  if (matches.length > 1) throw new Error(`The learning package has more than one course "${courseKey}"`);

  return toCourseImportDraftEntry(pkg, matches[0]);
}

/** Converts one course of a package into the import draft the ClassroomIO course importer accepts. */
function toCourseImportDraftEntry(
  pkg: LearningPackage,
  course: LearningPackage['courses'][number]
): TCourseImportDraftPayloadWithBlocks {
  const warnings: DraftWarning[] = [];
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
      const blocks = lessonBlocks(lesson, pkg.labels, warnings);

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
export function toCourseImportDrafts(pkg: LearningPackage): TCourseImportDraftPayloadWithBlocks[] {
  return pkg.courses.map((course) => toCourseImportDraftEntry(pkg, course));
}

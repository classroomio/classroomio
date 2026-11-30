import {
  textHtml,
  type CatalogueBlock,
  type LearningPackage,
  type LessonBlock,
  type PackageCourse,
  type PackageLabels,
  type PackageLesson,
  type QuizQuestion
} from '@cio/course-builder';
import { COURSE_BUILDER_BLOCK_TYPES } from '@cio/utils/constants/course-build';
import {
  AGENT_AUTHORED_BLOCK_TYPES,
  getBlockAgentAuthoring,
  parseBlockData,
  type TBlockType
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

/**
 * The block types the course builder's writer may use: those the AI assistant authors that
 * `COURSE_BUILDER_BLOCK_TYPES` allows, each with its purpose, its input as JSON Schema, and a check of an input against
 * the assistant's input schema and the stored data schema.
 */
export function courseBuilderBlockCatalogue(): CatalogueBlock[] {
  const allowed = new Set<string>(COURSE_BUILDER_BLOCK_TYPES);

  return AGENT_AUTHORED_BLOCK_TYPES.filter((type) => allowed.has(type)).flatMap((type) => {
    const agent = getBlockAgentAuthoring(type);
    if (!agent) return [];

    const validate = (input: Record<string, unknown>) => {
      const parsed = agent.inputSchema.safeParse(input);
      if (!parsed.success)
        return parsed.error.issues.map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`);

      return catalogueBlockData(type, input) ? [] : ['the block data is not valid'];
    };

    return [
      {
        type,
        purpose: agent.purpose,
        inputSchema: z.toJSONSchema(agent.inputSchema, { unrepresentable: 'any' }) as Record<string, unknown>,
        validate
      }
    ];
  });
}

/** The stored data of a catalogued lesson block, or null when its type is not allowed or its input is not valid. */
function catalogueBlockData(blockType: string, input: Record<string, unknown>): Record<string, unknown> | null {
  if (!(COURSE_BUILDER_BLOCK_TYPES as readonly string[]).includes(blockType)) return null;

  const agent = getBlockAgentAuthoring(blockType);
  const parsed = agent?.inputSchema.safeParse(input);
  if (!agent || !parsed?.success) return null;

  return parseBlockData(blockType as TBlockType, agent.fromInput(parsed.data, null));
}

function blockHtml(block: LessonBlock, labels: PackageLabels): string {
  switch (block.type) {
    case 'text':
      return demoteHeadings(block.html);
    case 'block':
      return catalogueBlockData(block.blockType, block.input) ? textHtml(block) : '';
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

/**
 * A lesson as ordered import blocks: runs of text and callouts become note blocks, an image or a video is a block of
 * its own where the text puts it, a catalogued block becomes a block of its type through its assistant contract, and
 * the lesson's sources close it as a note of their own, so the list can later be rendered from the stored references
 * and the block dropped. An image the dashboard could not load over https is left out, and so is a catalogued block
 * whose input is not valid, with a warning.
 */
function lessonBlocks(lesson: PackageLesson, labels: PackageLabels, warnings: DraftWarning[]): TBlockDraft[] {
  const blocks: TBlockDraft[] = [];
  const seenVideos = new Set<string>();
  let noteHtml: string[] = [];

  const flushNote = () => {
    if (noteHtml.length) blocks.push({ type: 'note', data: {}, content: noteHtml.join('\n') });
    noteHtml = [];
  };

  for (const block of lesson.blocks) {
    if (block.type === 'text' || block.type === 'callout') {
      noteHtml.push(blockHtml(block, labels));
      continue;
    }

    if (block.type === 'block') {
      const data = catalogueBlockData(block.blockType, block.input);
      if (!data) {
        warnings.push({
          code: 'lesson-block-dropped',
          message: `Dropped a ${block.blockType} block of lesson "${lesson.title}", because its content is not valid for that block type`,
          severity: 'warning'
        });
        continue;
      }

      flushNote();
      blocks.push({ type: block.blockType, data } as TBlockDraft);
      continue;
    }

    if (block.type === 'image') {
      if (!isSecureImageUrl(block.url)) continue;

      flushNote();
      const alt = block.alt ? { alt: block.alt.slice(0, 300) } : {};
      blocks.push({ type: 'image', data: { url: block.url, ...alt, fit: 'contain' } });
      continue;
    }

    if (block.type === 'video' && !seenVideos.has(block.url)) {
      seenVideos.add(block.url);
      flushNote();
      const videoType = VIDEO_TYPES.get(block.provider.toLowerCase()) ?? 'generic';
      blocks.push({ type: 'video', data: { type: videoType, link: block.url } });
    }
  }

  flushNote();
  if (lesson.sourceUrls.length) {
    blocks.push({ type: 'note', data: {}, content: sourceParagraph(lesson.sourceUrls, labels) });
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
          { label: 'True', isCorrect: answer },
          { label: 'False', isCorrect: !answer }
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
  const course = pkg.courses.find((entry) => entry.key === courseKey);
  if (!course) throw new Error(`The learning package has no course "${courseKey}"`);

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
  return pkg.courses.map((course) => toCourseImportDraft(pkg, course.key));
}

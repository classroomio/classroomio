import * as z from 'zod/v4';

import { withLessonMedia, type MediaOptions } from '../media/lesson-media';
import { matchVideo, type ChannelVideo } from '../media/youtube';
import {
  ENGLISH_PACKAGE_LABELS,
  ZPackageCourse,
  ZPackageLabels,
  ZPageLabels,
  type LessonBlock,
  type PackageCourse,
  type PackageLabels,
  type PackageSection,
  type PageLabels
} from '../package/schema';
import type { SectionBrief } from '../plan/briefs';
import type { CoursePlan } from '../plan/sections';
import type { GlossaryEntry } from '../understand/glossary';
import { mapLimit } from '../util/map-limit';
import type { StructuredCaller } from '../verify/types';
import { stopsChecking } from '../verify/answer-keys';
import {
  courseQuizOf,
  finalQuestionShares,
  MIN_FINAL_QUESTIONS,
  sectionQuiz,
  withoutRetested,
  type CheckedQuestions,
  type CourseQuiz,
  type Reinforcement,
  type SectionQuiz
} from './quizzes';
import { reinforcementAsk } from './reinforcement';
import { sectionVisuals, type SectionVisualsOptions, type Visuals } from './visuals';
import type { LessonConformance } from '../verify/conformance';
import { conformSection, type ConformedSection, type UncheckedLesson } from './conform-section';
import {
  writeSection,
  type CatalogueBlock,
  type CitedCaller,
  type CourseContext,
  type WrittenSection
} from './section-writer';

export interface WriteCourseInput extends Omit<MediaOptions, 'fetchedAt'> {
  plan: CoursePlan;
  briefs: SectionBrief[];
  glossary: GlossaryEntry[];
  fetchedAt: string;
  /** The organisation's own channel videos (`channelVideos`); a lesson without an embedded video gets its best match. */
  channelVideos?: ChannelVideo[];
  /** The host's block types the writer may use besides Markdown; none when absent. */
  blockCatalogue?: CatalogueBlock[];
  /** Sections written at once. */
  concurrency?: number;
  /** Pause between starting sections, so a burst does not hit rate limits. */
  staggerMs?: number;
  /** Called as each section's writing ends, written or not, for progress. */
  onSectionDone?: () => void;
  /** The course's language, as the visual checks read its numbers. */
  locale?: string;
  /**
   * Holds what one section's visuals request may cost out of what the build can spend without taking from anything
   * else (`SectionVisualsOptions.hold`); every request is paid for when absent.
   */
  holdVisuals?: SectionVisualsOptions['hold'];
  signal?: AbortSignal;
}

export interface WrittenCourse {
  course: PackageCourse;
  gaps: Array<{ topic: string; detail: string }>;
  /** What could not be written or kept, for the build report. */
  issues: string[];
  stats: { uncitedParagraphs: number; skippedMedia: number; images: number; videos: number; droppedQuestions: number };
  /** How the lessons measured against their specs; absent for courses written before lesson specs. */
  conformance?: {
    lessons: LessonConformance[];
    rewritten: string[];
    improved: string[];
    /** Lessons with a spec whose conformance check did not run, kept as written, with why. */
    unchecked: UncheckedLesson[];
  };
  /**
   * The in-lesson questions and key terms the quiz stage wrote for written lessons, when the catalogue holds
   * quiz-authored types; the finish stage checks them and places what passes.
   */
  reinforcement?: Reinforcement;
  /**
   * The visuals written for the written lessons and checked against their final text, the visuals dropped with their
   * problems, and the sections that got no request, when the catalogue builds visual pages; the finish stage checks
   * the visuals again and places what passes.
   */
  visuals?: Visuals;
}

const DEFAULT_CONCURRENCY = 12;
const DEFAULT_STAGGER_MS = 200;
/** Lessons of one section in flight at once: a section rarely plans more, so its lessons are written together. */
const LESSON_CONCURRENCY = 8;

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type SectionAttempt = { section: WrittenSection; failure: null } | { section: null; failure: string };

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function writeWithRetry(
  caller: CitedCaller,
  context: CourseContext,
  brief: SectionBrief,
  input: WriteCourseInput,
  only: string[]
): Promise<SectionAttempt> {
  try {
    const written = await writeSection(caller, context, brief, { signal: input.signal, only });
    if (!written.issues.length) return { section: written, failure: null };

    const again = await writeSection(caller, context, brief, {
      signal: input.signal,
      problems: written.issues,
      only
    }).catch(() => written);

    return { section: betterAttempt(written, again), failure: null };
  } catch (error) {
    if (input.signal?.aborted) return { section: null, failure: reasonOf(error) };

    return writeSection(caller, context, brief, { signal: input.signal, only }).then(
      (section): SectionAttempt => ({ section, failure: null }),
      (retryError): SectionAttempt => ({ section: null, failure: reasonOf(retryError) })
    );
  }
}

/** The attempt with more lessons written, or with fewer issues when both wrote as many; the retry when they tie. */
function betterAttempt(first: WrittenSection, retry: WrittenSection): WrittenSection {
  if (retry.lessons.length !== first.lessons.length) return retry.lessons.length > first.lessons.length ? retry : first;

  return retry.issues.length <= first.issues.length ? retry : first;
}

/** Waits until `staggerMs` has passed since the last start any caller was given, then records this one. */
function startSpacer(staggerMs: number): () => Promise<void> {
  let nextStartAt = Date.now();

  return () => {
    const startAt = Math.max(Date.now(), nextStartAt);
    nextStartAt = startAt + staggerMs;

    return pause(startAt - Date.now());
  };
}

function imageCount(blocks: LessonBlock[]): number {
  return blocks.reduce(
    (total, block) => total + (block.type === 'image' ? 1 : block.type === 'block' ? (block.images?.length ?? 0) : 0),
    0
  );
}

/** The brief with only the lessons that were written, for a quiz to test only what the section teaches. */
function writtenBrief(brief: SectionBrief, section: WrittenSection | null): SectionBrief | null {
  const written = new Set(section?.lessons.map((lesson) => lesson.key) ?? []);
  if (!written.size || brief.lessons.every((lesson) => written.has(lesson.key))) return null;

  return { ...brief, lessons: brief.lessons.filter((lesson) => written.has(lesson.key)) };
}

/** A section kept as written after its conformance check failed, listing each lesson with a spec as unchecked. */
function uncheckedSection(section: WrittenSection, brief: SectionBrief, error: unknown): ConformedSection {
  const reason = reasonOf(error);
  const specified = section.lessons.filter((lesson) =>
    brief.lessons.some((entry) => entry.key === lesson.key && entry.spec?.teaches.length)
  );

  return {
    section,
    conformance: [],
    rewritten: [],
    improved: [],
    unchecked: specified.map((lesson) => ({ lessonKey: lesson.key, reason }))
  };
}

interface WrittenLessons {
  section: WrittenSection;
  /** The section after each lesson's conformance check. */
  conforming: Promise<ConformedSection>;
}

/**
 * Writes a section one lesson a request, `LESSON_CONCURRENCY` at a time, each lesson from its own sources, and joins
 * the lessons in brief order. Each lesson's conformance check starts as soon as that lesson is written. A lesson that
 * cannot be written is left out and reported with the section's issues.
 */
async function writeByLesson(
  caller: CitedCaller & StructuredCaller,
  context: CourseContext,
  brief: SectionBrief,
  input: WriteCourseInput
): Promise<WrittenLessons> {
  const checks: Array<Promise<ConformedSection | null>> = [];
  const attempts = await mapLimit(brief.lessons, LESSON_CONCURRENCY, async (lesson, index) => {
    const attempt = await writeWithRetry(caller, context, brief, input, [lesson.key]);
    const writtenSection = attempt.section;
    checks[index] = writtenSection
      ? conformSection(caller, context, brief, writtenSection, input.signal).catch((error: unknown) =>
          uncheckedSection(writtenSection, brief, error)
        )
      : Promise.resolve(null);

    return attempt;
  });
  const sections = attempts.flatMap((attempt) => (attempt.section ? [attempt.section] : []));
  const failures = attempts.flatMap((attempt, index) =>
    attempt.failure ? [`Lesson ${brief.lessons[index].key} was not written: ${attempt.failure}`] : []
  );
  const section: WrittenSection = {
    key: brief.section.key,
    title: brief.section.title,
    lessons: sections.flatMap((written) => written.lessons),
    gaps: sections.flatMap((written) => written.gaps),
    issues: [...sections.flatMap((written) => written.issues), ...failures]
  };
  const conforming = Promise.all(checks).then((conformed) => {
    const checked = conformed.map((entry, index) => entry?.section ?? attempts[index].section);

    return {
      section: {
        ...section,
        lessons: checked.flatMap((written) => written?.lessons ?? []),
        gaps: checked.flatMap((written) => written?.gaps ?? [])
      },
      conformance: conformed.flatMap((entry) => entry?.conformance ?? []),
      rewritten: conformed.flatMap((entry) => entry?.rewritten ?? []),
      improved: conformed.flatMap((entry) => entry?.improved ?? []),
      unchecked: conformed.flatMap((entry) => entry?.unchecked ?? [])
    };
  });

  return { section, conforming };
}

/**
 * The visuals of a section's lessons once they are final, requested beside the other sections' writing and the quiz
 * requests. Any failure leaves the section without visuals, listed with the reason: a visual never fails a course.
 */
async function finalVisuals(
  caller: StructuredCaller,
  brief: SectionBrief,
  conforming: Promise<ConformedSection>,
  input: WriteCourseInput
): Promise<Visuals> {
  const { section } = await conforming;
  if (!section.lessons.length) return { visuals: [], dropped: [], skippedSections: [] };

  return sectionVisuals(caller, brief.section, section.lessons, {
    locale: input.locale,
    signal: input.signal,
    hold: input.holdVisuals
  }).catch((error: unknown) => ({
    visuals: [],
    dropped: [],
    skippedSections: [{ sectionKey: brief.section.key, reason: `the request for them failed: ${reasonOf(error)}` }]
  }));
}

/** What the quiz stage wrote for the kept sections' lessons, for the lessons that were written. */
function writtenReinforcement(quizzes: Array<SectionQuiz | null>, sections: PackageSection[]): Reinforcement {
  const written = new Set(sections.flatMap((section) => section.lessons.map((lesson) => lesson.key)));
  const all = quizzes.flatMap((quiz) => (quiz?.reinforcement ? [quiz.reinforcement] : []));
  const questions = all.flatMap((entry) => entry.questions);
  const terms = all.flatMap((entry) => entry.terms);

  return {
    questions: questions.filter((entry) => written.has(entry.lessonKey)),
    terms: terms.filter((entry) => written.has(entry.lessonKey)),
    problems: [
      ...all.flatMap((entry) => entry.problems),
      ...questions
        .filter((entry) => !written.has(entry.lessonKey))
        .map((entry) => `In-lesson question of ${entry.lessonKey} dropped: the lesson was not written.`),
      ...terms
        .filter((entry) => !written.has(entry.lessonKey))
        .map((entry) => `Key term "${entry.term}" of ${entry.lessonKey} dropped: the lesson was not written.`)
    ],
    skippedSections: all.flatMap((entry) => entry.skippedSections ?? [])
  };
}

/** The final quiz without questions that test an item a section check already tests, while 10 questions are left. */
function withoutSectionFacts(quiz: CourseQuiz, checks: Array<CheckedQuestions | null>): CourseQuiz {
  const sectionFacts = new Set(checks.flatMap((check) => check?.factIds ?? []).filter((id): id is string => !!id));
  const final = withoutRetested(
    { questions: quiz.finalQuiz, factIds: quiz.finalFactIds, problems: quiz.problems },
    sectionFacts,
    MIN_FINAL_QUESTIONS
  );

  return { ...quiz, finalQuiz: final.questions, finalFactIds: final.factIds, problems: final.problems };
}

/**
 * In-lesson questions without those that test an item the written lessons no longer teach; a question without a
 * `factId` stays, and so does one whose item the lessons still teach.
 */
export function withoutUntaughtQuestions(
  reinforcement: Reinforcement,
  untaught: ReadonlySet<string | undefined>
): Reinforcement {
  if (!untaught.size) return reinforcement;

  const kept = reinforcement.questions.map((entry) => !entry.factId || !untaught.has(entry.factId));
  if (kept.every(Boolean)) return reinforcement;

  return {
    ...reinforcement,
    questions: reinforcement.questions.filter((_, position) => kept[position]),
    problems: [
      ...reinforcement.problems,
      ...reinforcement.questions
        .filter((_, position) => !kept[position])
        .map((entry) => `In-lesson question of ${entry.lessonKey} dropped: the lesson no longer teaches its item.`)
    ]
  };
}

/**
 * A section's checked questions without those testing an item the written lessons no longer teach, so the final quiz
 * is built from what the kept lessons teach rather than from the speculative first draft.
 */
export function withoutUntaughtItems(
  checked: CheckedQuestions,
  untaught: ReadonlySet<string | undefined>
): CheckedQuestions {
  if (!untaught.size) return checked;

  const kept = checked.factIds.map((factId) => !factId || !untaught.has(factId));
  if (kept.every(Boolean)) return checked;

  return {
    questions: checked.questions.filter((_, position) => kept[position]),
    factIds: checked.factIds.filter((_, position) => kept[position]),
    problems: [
      ...checked.problems,
      ...checked.questions
        .filter((_, position) => !kept[position])
        .map(
          (question) =>
            `Question "${question.prompt.slice(0, 60)}" tests an item the section no longer teaches; left out.`
        )
    ]
  };
}

/**
 * Writes every section of one planned course from its briefs, with its checks, final quiz, practice tasks and media.
 * Sections are written `concurrency` at a time, each started at least `staggerMs` after the one before, each one lesson
 * a request, `LESSON_CONCURRENCY` at a time; a lesson that fails is written once more, then left out and reported. One
 * quiz request per section writes its check, its share of the final quiz and its practice task; a section that lost a
 * lesson has them written again from the lessons it kept, and a section that could not be written adds none of them.
 * Each lesson's conformance check starts as soon as that lesson is written.
 */
export async function writeCourse(
  caller: CitedCaller & StructuredCaller,
  input: WriteCourseInput
): Promise<WrittenCourse> {
  const context: CourseContext = {
    courseTitle: input.plan.title,
    audience: input.plan.course.audience,
    outcomes: input.plan.outcomes,
    glossary: input.glossary,
    fetchedAt: input.fetchedAt,
    blockCatalogue: input.blockCatalogue
  };
  const concurrency = input.concurrency ?? DEFAULT_CONCURRENCY;
  const staggerMs = input.staggerMs ?? DEFAULT_STAGGER_MS;

  const finalShares = finalQuestionShares(input.briefs);
  const ask = reinforcementAsk(input.blockCatalogue ?? []);
  const visualsAsked = (input.blockCatalogue ?? []).some((entry) => entry.by === 'page' && !!entry.pages.visual);
  const quizOf = (brief: SectionBrief, finalQuestions: number) =>
    sectionQuiz(caller, brief, finalQuestions, input.signal, ask).catch((error: unknown) => {
      if (input.signal?.aborted || stopsChecking(error)) throw error;

      return null;
    });
  const sectionQuizzes = input.briefs.map((brief, index) => quizOf(brief, finalShares[index]));
  for (const quiz of sectionQuizzes) quiz.catch(() => undefined);

  const written: Array<WrittenSection | null> = new Array(input.briefs.length).fill(null);
  const conforming: Array<Promise<ConformedSection> | null> = new Array(input.briefs.length).fill(null);
  const visuals: Array<Promise<Visuals>> = [];
  const queue = input.briefs.map((_, index) => index);
  const nextStart = startSpacer(staggerMs);
  const work = async () => {
    for (let index = queue.shift(); index !== undefined && !input.signal?.aborted; index = queue.shift()) {
      await nextStart();
      input.signal?.throwIfAborted();
      const lessons = await writeByLesson(caller, context, input.briefs[index], input);
      written[index] = lessons.section;
      conforming[index] = lessons.conforming;
      if (visualsAsked) visuals.push(finalVisuals(caller, input.briefs[index], lessons.conforming, input));
      input.onSectionDone?.();
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, work));

  const conformed = await Promise.all(conforming);
  const writtenQuizzes = await Promise.all(sectionQuizzes);
  const quizzes = await Promise.all(
    input.briefs.map((brief, index) => {
      const retained = writtenBrief(brief, conformed[index]?.section ?? written[index]);

      return retained ? quizOf(retained, finalShares[index]) : writtenQuizzes[index];
    })
  );

  const issues: string[] = [];
  const gaps: WrittenCourse['gaps'] = [];
  const stats = { uncitedParagraphs: 0, skippedMedia: 0, images: 0, videos: 0, droppedQuestions: 0 };
  const sections: PackageSection[] = [];
  const usedVideos = new Set<string>();
  const keptQuizzes: Array<SectionQuiz | null> = new Array(input.briefs.length).fill(null);

  for (const [index, brief] of input.briefs.entries()) {
    const section = conformed[index]?.section ?? written[index];
    if (!section || !section.lessons.length) {
      const reason = section?.issues.join(' ') ?? 'not started';
      issues.push(`Section "${brief.section.title}" could not be written: ${reason}`);
      continue;
    }

    issues.push(...section.issues.map((issue) => `${brief.section.title}: ${issue}`));
    gaps.push(...section.gaps);

    const untaught = new Set(
      conformed[index]?.conformance.flatMap((entry) =>
        entry.failures
          .filter((failure) => failure.check === 'stated' || failure.check === 'fact-cited')
          .map((failure) => failure.subject)
      ) ?? []
    );
    const withoutUntaught = (checked: CheckedQuestions) => withoutUntaughtItems(checked, untaught);

    const lessons = [];
    for (const lesson of section.lessons) {
      const briefLesson = brief.lessons.find((candidate) => candidate.key === lesson.key)!;
      const media = await withLessonMedia(lesson.blocks, briefLesson, { ...input, fetchedAt: input.fetchedAt });
      stats.uncitedParagraphs += lesson.uncitedParagraphs;
      stats.skippedMedia += media.skipped;
      stats.images += imageCount(media.blocks);
      stats.videos += media.blocks.filter((block) => block.type === 'video').length;
      const channelMatch = media.blocks.some((block) => block.type === 'video')
        ? null
        : matchVideo(
            lesson.title,
            (input.channelVideos ?? []).filter((video) => !usedVideos.has(video.id))
          );
      if (channelMatch) {
        usedVideos.add(channelMatch.video.id);
        media.blocks.push({
          type: 'video',
          provider: 'YouTube',
          url: channelMatch.video.url,
          title: channelMatch.video.title,
          citation: null
        });
      }
      stats.videos += channelMatch ? 1 : 0;
      const { uncitedParagraphs: _uncited, ...packageLesson } = lesson;
      lessons.push({ ...packageLesson, blocks: media.blocks });
    }

    const quiz = quizzes[index];
    const reinforcement = quiz?.reinforcement && withoutUntaughtQuestions(quiz.reinforcement, untaught);
    keptQuizzes[index] = quiz
      ? {
          ...quiz,
          check: withoutUntaught(quiz.check),
          final: withoutUntaught(quiz.final),
          ...(reinforcement && { reinforcement })
        }
      : null;
    const check = keptQuizzes[index]?.check;
    if (!check) issues.push(`Section "${brief.section.title}": its check could not be written.`);
    stats.droppedQuestions += check?.problems.length ?? 0;
    sections.push({ key: section.key, title: section.title, lessons, check: check?.questions ?? [] });
  }

  const writtenQuiz = courseQuizOf(keptQuizzes);
  if (!writtenQuiz) issues.push('The final quiz could not be written.');
  const finalQuiz =
    writtenQuiz &&
    withoutSectionFacts(
      writtenQuiz,
      keptQuizzes.map((kept) => kept?.check ?? null)
    );
  stats.droppedQuestions += finalQuiz?.problems.length ?? 0;

  const course: PackageCourse = {
    key: input.plan.course.key,
    title: input.plan.title,
    description: input.plan.description,
    audience: input.plan.course.audience,
    outcomes: input.plan.outcomes,
    sections,
    finalQuiz: finalQuiz?.finalQuiz ?? [],
    practiceTasks: finalQuiz?.practiceTasks ?? []
  };
  const valid = ZPackageCourse.safeParse(course);
  if (!valid.success)
    issues.push(...valid.error.issues.map((issue) => `Package: ${issue.path.join('.')}: ${issue.message}`));

  const conformance = {
    lessons: conformed.flatMap((entry) => entry?.conformance ?? []),
    rewritten: conformed.flatMap((entry) => entry?.rewritten ?? []),
    improved: conformed.flatMap((entry) => entry?.improved ?? []),
    unchecked: conformed.flatMap((entry) => entry?.unchecked ?? [])
  };
  const reinforcement = ask.questions || ask.terms ? writtenReinforcement(keptQuizzes, sections) : undefined;
  const drawn = visualsAsked ? await Promise.all(visuals) : null;

  return {
    course,
    gaps,
    issues,
    stats,
    conformance,
    ...(reinforcement && { reinforcement }),
    ...(drawn && {
      visuals: {
        visuals: drawn.flatMap((entry) => entry.visuals),
        dropped: drawn.flatMap((entry) => entry.dropped),
        skippedSections: drawn.flatMap((entry) => entry.skippedSections)
      }
    })
  };
}

export const LABELS_SYSTEM = [
  'Translate the fixed labels of a training course into the language given.',
  'Keep {section}, {course}, {correct}, {total}, {n} and {lesson} exactly as they are. Short, natural wording a course in that',
  'language would use.'
].join('\n');

/**
 * The labels a host adds around generated content, in the course's language: English as written, any other translated
 * once. The core words and each kind of page's words are checked apart: a part the translation gets wrong stays English,
 * the rest stays translated.
 */
export async function packageLabels(
  caller: StructuredCaller,
  locale: string,
  signal?: AbortSignal
): Promise<PackageLabels> {
  if (/^en\b/i.test(locale)) return ENGLISH_PACKAGE_LABELS;

  const { pages, ...words } = ENGLISH_PACKAGE_LABELS;
  const strings = (labels: object) => z.object(Object.fromEntries(Object.keys(labels).map((key) => [key, z.string()])));
  const ZLabelsDraft = strings(words).extend({
    pages: z.object(Object.fromEntries(Object.entries(pages ?? {}).map(([kind, labels]) => [kind, strings(labels)])))
  });
  const draft = await caller.structured({
    role: 'writer',
    system: LABELS_SYSTEM,
    content: [
      { type: 'text', text: `Language: ${locale}\nLabels:\n${JSON.stringify(ENGLISH_PACKAGE_LABELS, null, 2)}` }
    ],
    schema: ZLabelsDraft,
    maxTokens: 4_000,
    signal
  });
  const { pages: draftPages, ...draftWords } = draft as { pages?: Record<string, unknown> };
  const core = ZPackageLabels.omit({ pages: true }).safeParse(draftWords);
  const pageLabels = Object.fromEntries(
    Object.entries(ZPageLabels.shape).map(([kind, schema]) => {
      const translated = schema.safeParse(draftPages?.[kind]);

      return [kind, translated.success ? translated.data : pages![kind as keyof PageLabels]];
    })
  ) as PageLabels;

  return { ...(core.success ? core.data : words), pages: pageLabels };
}

import { BudgetExceededError, ModelConfigError } from '../llm/types';
import { isTextBearing, type PackageCourse, type PackageLesson, type QuizQuestion } from '../package/schema';
import {
  lessonBlockEntries,
  type CatalogueBlock,
  type PageCatalogueBlock,
  type WriterCatalogueBlock
} from '../write/section-writer';
import type { ConcurrencyLimiter } from '../understand/card-limiter';
import { mapLimit } from '../util/map-limit';
import { checkAnswerKey } from './answer-keys';
import { checkLessonClaims, type ClaimResult, type ClaimSource } from './claims';
import { lessonCodeChecks, type CodeCheckContext } from './code-checks';
import { citedSourceText, figureProblems } from './conformance';
import { lessonTarget, questionTarget, type BlockLookup, type CheckIssue, type StructuredCaller } from './types';

export interface QuestionRef {
  /** A section key, `final` or `practice`. */
  group: string;
  /** 1-based position within its group. */
  index: number;
  question: QuizQuestion;
}

/** Every question of a course with the group and position its check target names. */
export function courseQuestions(course: PackageCourse): QuestionRef[] {
  const group = (name: string, questions: QuizQuestion[]) =>
    questions.map((question, position) => ({ group: name, index: position + 1, question }));

  return [
    ...course.sections.flatMap((section) => group(section.key, section.check)),
    ...group('final', course.finalQuiz),
    ...group('practice', course.practiceTasks)
  ];
}

export interface CheckContext extends CodeCheckContext {
  /** Each lesson's source ranges by lesson key (`lessonSources`); without them claims are checked on their citations only. */
  lessonSources?: ReadonlyMap<string, ClaimSource[]>;
  /** The host's block catalogue the course was written with; without it every catalogued block is checked as claims. */
  blockCatalogue?: CatalogueBlock[];
}

export interface LessonCheck {
  results: ClaimResult[];
  issues: CheckIssue[];
}

/** The claim check and the code checks of one lesson. */
export async function checkLesson(
  caller: StructuredCaller,
  lesson: PackageLesson,
  context: CheckContext,
  signal?: AbortSignal
): Promise<LessonCheck> {
  const sources = context.lessonSources?.get(lesson.key);
  const claims = await checkLessonClaims(caller, lesson, context.blocks, { sources, signal });

  return { results: claims.results, issues: [...claims.issues, ...lessonCodeChecks(lesson, context)] };
}

/** The answer-key check of one question. */
export function checkQuestion(
  caller: StructuredCaller,
  ref: QuestionRef,
  blocks: BlockLookup,
  signal?: AbortSignal
): Promise<CheckIssue[]> {
  return checkAnswerKey(caller, ref.question, { group: ref.group, index: ref.index }, blocks, signal);
}

export interface CourseCheck {
  issues: CheckIssue[];
  /** The checker's verdict on every claim, by lesson key. */
  claims: Map<string, ClaimResult[]>;
  /**
   * Items whose check request still failed after `CHECK_ATTEMPTS` tries, with why; they are neither passed nor flagged,
   * so a course with any is not checked.
   */
  unchecked: Array<{ target: string; reason: string }>;
}

export const DEFAULT_CHECK_CONCURRENCY = 24;
const CHECK_ATTEMPTS = 3;

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** A failure no retry can mend, which stops the whole check: the budget is spent or the model cannot be used. */
export function stopsChecking(error: unknown): boolean {
  return error instanceof BudgetExceededError || error instanceof ModelConfigError;
}

/** Runs a check up to `CHECK_ATTEMPTS` times while it fails with something a retry can mend. */
export async function withRetries<Result>(check: () => Promise<Result>, signal?: AbortSignal): Promise<Result> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await check();
    } catch (error) {
      if (attempt >= CHECK_ATTEMPTS || signal?.aborted || stopsChecking(error)) throw error;
    }
  }
}

/**
 * Runs every check of a course: claims and code checks per lesson, the key of every question, `concurrency` at a time,
 * each also holding a slot of `limiter` when given. A failed check is tried again; one that still fails is listed as
 * unchecked, and a spent budget, an unusable model or an aborted signal rejects the whole check.
 */
export async function checkCourse(
  caller: StructuredCaller,
  course: PackageCourse,
  context: CheckContext,
  options: { concurrency?: number; limiter?: ConcurrencyLimiter; signal?: AbortSignal } = {}
): Promise<CourseCheck> {
  const concurrency = options.concurrency ?? DEFAULT_CHECK_CONCURRENCY;
  const lessons = course.sections.flatMap((section) => section.lessons);
  const questions = courseQuestions(course);
  const unchecked: CourseCheck['unchecked'] = [];

  const lessonChecks = new Array<LessonCheck>(lessons.length);
  const questionIssues = new Array<CheckIssue[]>(questions.length);
  const checked = async <Result>(target: string, check: () => Promise<Result>, fallback: () => Result) => {
    options.signal?.throwIfAborted();
    const result = await withRetries(check, options.signal).catch((error): Result => {
      if (stopsChecking(error) || options.signal?.aborted) throw error;
      unchecked.push({ target, reason: reasonOf(error) });

      return fallback();
    });
    options.signal?.throwIfAborted();

    return result;
  };
  const checkJobs = [
    ...lessons.map((lesson, index) => async () => {
      lessonChecks[index] = await checked(
        lessonTarget(lesson.key),
        () => checkLesson(caller, lesson, context, options.signal),
        () => ({ results: [], issues: lessonCodeChecks(lesson, context) })
      );
    }),
    ...questions.map((ref, index) => async () => {
      questionIssues[index] = await checked(
        questionTarget(ref.group, ref.index),
        () => checkQuestion(caller, ref, context.blocks, options.signal),
        () => []
      );
    })
  ];
  await mapLimit(checkJobs, concurrency, (job) => (options.limiter ? options.limiter.run(job, options.signal) : job()));

  return {
    issues: [...lessonChecks.flatMap((check) => check.issues), ...questionIssues.flat()],
    claims: new Map(lessons.map((lesson, index) => [lesson.key, lessonChecks[index].results])),
    unchecked
  };
}

/**
 * Takes out the writer's catalogued blocks, a page entry's dashboards among them, checked by their figures whose
 * numbers the text they cite does not write as quantities in one unit form, or whose entry's `figures` rules them out,
 * so no unverified number is exported. A lesson keeps its place while it has text left; one left with no text goes too,
 * and is listed. The text of every catalogued block is then checked as claims with the lesson.
 */
export function withCheckedCatalogueBlocks(
  course: PackageCourse,
  context: CheckContext
): { course: PackageCourse; removed: Array<{ target: string; reason: string }> } {
  const catalogue = new Map<string, WriterCatalogueBlock | PageCatalogueBlock>(
    lessonBlockEntries(context.blockCatalogue ?? []).map((entry) => [entry.type, entry])
  );
  const removed: Array<{ target: string; reason: string }> = [];
  const checkedLesson = (lesson: PackageLesson): PackageLesson[] => {
    const blocks = lesson.blocks.filter((block, index) => {
      const entry = block.type === 'block' ? catalogue.get(block.blockType) : undefined;
      if (block.type !== 'block' || !entry) return true;

      const problems = figureProblems(entry, block.input, citedSourceText(block, context.blocks));
      if (!problems.length) return true;

      removed.push({
        target: lessonTarget(lesson.key),
        reason: `${block.blockType} block ${index + 1} removed: ${problems.join('; ')}`
      });

      return false;
    });
    if (blocks.length === lesson.blocks.length) return [lesson];
    if (blocks.some(isTextBearing)) return [{ ...lesson, blocks }];

    removed.push({ target: lessonTarget(lesson.key), reason: 'lesson removed: no text was left' });

    return [];
  };
  const sections = course.sections.map((section) => ({ ...section, lessons: section.lessons.flatMap(checkedLesson) }));

  return { course: removed.length ? { ...course, sections } : course, removed };
}

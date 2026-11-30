import { BudgetExceededError, ModelConfigError } from '../llm/types';
import type { PackageCourse, PackageLesson, QuizQuestion } from '../package/schema';
import type { CatalogueBlock } from '../write/section-writer';
import { mapLimit } from '../util/map-limit';
import { checkAnswerKey } from './answer-keys';
import { checkLessonClaims, type ClaimResult, type ClaimSource } from './claims';
import { lessonCodeChecks, type CodeCheckContext } from './code-checks';
import { citedSourceText, questionProblems, unstatedFigures } from './conformance';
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
  const unclaimed = new Set(
    (context.blockCatalogue ?? []).filter((entry) => entry.check === 'question').map((entry) => entry.type)
  );
  const claims = await checkLessonClaims(caller, lesson, context.blocks, { sources, unclaimed, signal });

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

const DEFAULT_CHECK_CONCURRENCY = 24;
const CHECK_ATTEMPTS = 3;

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** A failure no retry can mend, which stops the whole check: the budget is spent or the model cannot be used. */
function stopsChecking(error: unknown): boolean {
  return error instanceof BudgetExceededError || error instanceof ModelConfigError;
}

/** Runs a check up to `CHECK_ATTEMPTS` times while it fails with something a retry can mend. */
async function withRetries<Result>(check: () => Promise<Result>, signal?: AbortSignal): Promise<Result> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await check();
    } catch (error) {
      if (attempt >= CHECK_ATTEMPTS || signal?.aborted || stopsChecking(error)) throw error;
    }
  }
}

/**
 * Runs every check of a course: claims and code checks per lesson, the key of every question, `concurrency` at a time.
 * A failed check is tried again; one that still fails is listed as unchecked, and a spent budget or an unusable model
 * rejects the whole check.
 */
export async function checkCourse(
  caller: StructuredCaller,
  course: PackageCourse,
  context: CheckContext,
  options: { concurrency?: number; signal?: AbortSignal } = {}
): Promise<CourseCheck> {
  const concurrency = options.concurrency ?? DEFAULT_CHECK_CONCURRENCY;
  const lessons = course.sections.flatMap((section) => section.lessons);
  const questions = courseQuestions(course);
  const unchecked: CourseCheck['unchecked'] = [];

  const lessonChecks = new Array<LessonCheck>(lessons.length);
  const questionIssues = new Array<CheckIssue[]>(questions.length);
  const checkJobs = [
    ...lessons.map((lesson, index) => async () => {
      lessonChecks[index] = await withRetries(
        () => checkLesson(caller, lesson, context, options.signal),
        options.signal
      ).catch((error): LessonCheck => {
        if (stopsChecking(error)) throw error;
        unchecked.push({ target: `lesson:${lesson.key}`, reason: reasonOf(error) });

        return { results: [], issues: lessonCodeChecks(lesson, context) };
      });
    }),
    ...questions.map((ref, index) => async () => {
      questionIssues[index] = await withRetries(
        () => checkQuestion(caller, ref, context.blocks, options.signal),
        options.signal
      ).catch((error): CheckIssue[] => {
        if (stopsChecking(error)) throw error;
        unchecked.push({ target: questionTarget(ref.group, ref.index), reason: reasonOf(error) });

        return [];
      });
    })
  ];
  await mapLimit(checkJobs, concurrency, (job) => job());

  return {
    issues: [...lessonChecks.flatMap((check) => check.issues), ...questionIssues.flat()],
    claims: new Map(lessons.map((lesson, index) => [lesson.key, lessonChecks[index].results])),
    unchecked
  };
}

/** Why a catalogued block's key or figures fail their check; null when they pass. */
async function catalogueBlockProblem(
  caller: StructuredCaller,
  entry: CatalogueBlock,
  block: Extract<PackageLesson['blocks'][number], { type: 'block' }>,
  target: { group: string; index: number },
  context: CheckContext,
  signal?: AbortSignal
): Promise<string | null> {
  if (entry.check === 'figures') {
    const figures = unstatedFigures(block.input, citedSourceText(block, context.blocks));

    return figures.length ? `${figures.join(', ')} not written in the text it cites` : null;
  }
  if (entry.check !== 'question') return null;

  const asked = entry.asQuestion(block.input);
  if (!asked) return 'its question is not valid';

  const broken = questionProblems(asked);
  if (broken.length) return broken.join('; ');

  const question: QuizQuestion = {
    type: 'single',
    prompt: asked.prompt,
    points: 1,
    options: asked.options,
    supportBlockIds: [...new Set(block.citations.flatMap((citation) => citation.blockIds))],
    bloom: 'understand'
  };
  const issues = await withRetries(() => checkAnswerKey(caller, question, target, context.blocks, signal), signal);

  return issues.length ? issues.map((issue) => issue.reason).join('; ') : null;
}

/**
 * Checks the catalogued blocks whose entry checks them as a question or by their figures. A question must meet the quiz
 * option rules, then is solved blind against the blocks it cites and its wrong options audited, as a quiz question is,
 * so one that still breaks the rules after its rewrite is not exported; figures must each be written in the
 * text the block cites. A block that fails, or whose check still fails after `CHECK_ATTEMPTS` tries, is taken out and
 * its lesson kept, so no unverified key or number is exported. A spent budget or an unusable model rejects the check.
 */
export async function withCheckedCatalogueBlocks(
  caller: StructuredCaller,
  course: PackageCourse,
  context: CheckContext,
  options: { concurrency?: number; signal?: AbortSignal } = {}
): Promise<{ course: PackageCourse; removed: Array<{ target: string; reason: string }> }> {
  const catalogue = new Map((context.blockCatalogue ?? []).map((entry) => [entry.type, entry]));
  const failed = new Map<PackageLesson['blocks'][number], string>();
  const removed: Array<{ target: string; reason: string }> = [];

  const jobs = course.sections.flatMap((section) =>
    section.lessons.flatMap((lesson) =>
      lesson.blocks.flatMap((block, index) => {
        const entry = block.type === 'block' ? catalogue.get(block.blockType) : undefined;
        if (block.type !== 'block' || !entry || entry.check === 'claims') return [];

        return [
          async () => {
            const target = { group: lesson.key, index: index + 1 };
            const problem = await catalogueBlockProblem(caller, entry, block, target, context, options.signal).catch(
              (error: unknown) => {
                if (stopsChecking(error)) throw error;

                return `it could not be checked: ${reasonOf(error)}`;
              }
            );
            if (!problem) return;

            failed.set(block, problem);
            removed.push({
              target: lessonTarget(lesson.key),
              reason: `${block.blockType} block ${index + 1} removed: ${problem}`
            });
          }
        ];
      })
    )
  );
  await mapLimit(jobs, options.concurrency ?? DEFAULT_CHECK_CONCURRENCY, (job) => job());
  if (!failed.size) return { course, removed };

  const sections = course.sections.map((section) => ({
    ...section,
    lessons: section.lessons.map((lesson) => ({
      ...lesson,
      blocks: lesson.blocks.filter((block) => !failed.has(block))
    }))
  }));

  return { course: { ...course, sections }, removed };
}

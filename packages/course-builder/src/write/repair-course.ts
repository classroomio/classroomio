import {
  isTextBearing,
  itemImageBlocks,
  textHtml,
  type LessonBlock,
  type PackageCourse,
  type PackageLesson,
  type QuizQuestion
} from '../package/schema';
import { lessonSources, type SectionBrief } from '../plan/briefs';
import type { ConcurrencyLimiter } from '../understand/card-limiter';
import {
  checkLesson,
  checkQuestion,
  courseQuestions,
  orphanedQuestions,
  type CheckContext,
  type QuestionRef
} from '../verify/check-course';
import { stopsChecking } from '../verify/answer-keys';
import { isGrounded, withCorrectedCitations, withKeptBlocks, type ClaimResult } from '../verify/claims';
import { cleanCitations, codeChecks, withoutUnreadLinks, withoutUnverifiedVideos } from '../verify/code-checks';
import type { BlockLookup } from '../verify/types';
import { repairLoop } from '../verify/repair';
import {
  questionTarget,
  REPORT_ONLY_KINDS,
  type CheckIssue,
  type IssueKind,
  type StructuredCaller
} from '../verify/types';
import { rewriteQuestion } from './quizzes';
import { rewritePassages, type CitedCaller, type CourseContext, type FlaggedPassage } from './section-writer';

export interface RepairCourseInput {
  course: PackageCourse;
  briefs: SectionBrief[];
  context: CourseContext;
  /** The checks' context; its lesson sources default to the briefs'. */
  checks: CheckContext;
  /** What `checkCourse` found. */
  issues: CheckIssue[];
  /** The checker's verdicts from `checkCourse`, by lesson key. */
  claims: ReadonlyMap<string, ClaimResult[]>;
  concurrency?: number;
  /** A limit shared with work running alongside; each item repaired holds one of its slots. */
  limiter?: ConcurrencyLimiter;
  signal?: AbortSignal;
}

export interface RepairRemoval {
  target: string;
  /** `blocks` when only the text blocks holding unsupported claims were taken out of a lesson. */
  what: 'blocks' | 'lesson' | 'section' | 'question';
  reason: string;
}

export interface RepairedCourse {
  course: PackageCourse;
  repaired: string[];
  removed: RepairRemoval[];
  /** Citations extended in code because another block of the lesson's sources states the claim. */
  correctedCitations: number;
  /** Issues repair does not act on, for the build report. */
  reported: CheckIssue[];
  /** Model requests that failed during repair, by item. */
  failures: Array<{ target: string; reason: string }>;
}

const CODE_KINDS: ReadonlySet<IssueKind> = new Set<IssueKind>([
  'unknown-link',
  'excluded-citation',
  'missing-block',
  'unknown-name',
  'other-course'
]);
const DEFAULT_REPAIR_CONCURRENCY = 12;

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function parseQuestionTarget(target: string): { group: string; index: number } {
  const body = target.slice('question:'.length);
  const hash = body.lastIndexOf('#');

  return { group: body.slice(0, hash), index: Number(body.slice(hash + 1)) };
}

function flaggedPassages(lesson: PackageLesson, results: ClaimResult[]): FlaggedPassage[] {
  const problems = new Map<number, string[]>();
  for (const result of results.filter((entry) => !isGrounded(entry))) {
    const index = result.claim.blockIndex;
    problems.set(index, [...(problems.get(index) ?? []), `"${result.claim.text}": ${result.reason}`]);
  }

  return [...problems].flatMap(([blockIndex, reasons]) => {
    const block = lesson.blocks[blockIndex];
    if (!block || !isTextBearing(block)) return [];

    return [{ blockIndex, html: textHtml(block), problems: reasons }];
  });
}

function countCorrections(results: ClaimResult[]): number {
  return results.filter((result) => result.verdict === 'supported-elsewhere').length;
}

class CourseItems {
  constructor(readonly course: PackageCourse) {}

  lessons(): PackageLesson[] {
    return this.course.sections.flatMap((section) => section.lessons);
  }

  lesson(key: string): PackageLesson | undefined {
    return this.lessons().find((lesson) => lesson.key === key);
  }

  replaceLesson(lesson: PackageLesson): void {
    for (const section of this.course.sections)
      section.lessons = section.lessons.map((existing) => (existing.key === lesson.key ? lesson : existing));
  }

  questionList(group: string): QuizQuestion[] | undefined {
    if (group === 'final') return this.course.finalQuiz;
    if (group === 'practice') return this.course.practiceTasks;

    return this.course.sections.find((section) => section.key === group)?.check;
  }
}

/**
 * Repairs a checked course without losing supported text. In code: unread links, unverified videos, citations of excluded
 * or missing blocks are taken out, and a citation is extended wherever the checker found another block stating the
 * claim. Then only the flagged passages of a lesson are rewritten (role `repair`) from its section's sources, and each flagged
 * question from the sources it cites, then checked again, at most twice. A lesson rewrite that cannot be checked again
 * is undone, and a question rewrite that would add a second true/false question is not applied. A passage that still
 * fails is taken out, and so is a text block left citing nothing; a lesson goes only when no text is left; a question
 * that still fails goes. Report-only issues pass through untouched.
 */
export async function repairCourse(
  caller: CitedCaller & StructuredCaller,
  input: RepairCourseInput
): Promise<RepairedCourse> {
  const sources = input.checks.lessonSources ?? lessonSources(input.briefs);
  const checks: CheckContext = { ...input.checks, lessonSources: sources };
  const fetchedAt = input.context.fetchedAt;
  const items = new CourseItems(structuredClone(input.course));
  const preRepair = items.lessons();
  let correctedCitations = 0;
  const corrected = (lesson: PackageLesson, results: ClaimResult[]) => {
    correctedCitations += countCorrections(results);

    return withCorrectedCitations(lesson, results, sources.get(lesson.key) ?? [], checks.blocks, fetchedAt);
  };

  const hadText = new Set(
    items
      .lessons()
      .filter((lesson) => lesson.blocks.some(isTextBearing))
      .map((lesson) => lesson.key)
  );
  const lastChecked = new Map<string, PackageLesson>();
  const lastClaims = new Map<string, ClaimResult[]>();
  for (const lesson of items.lessons()) {
    const results = input.claims.get(lesson.key) ?? [];
    const correctedLesson = corrected(withoutUnreadLinks(lesson, checks.allowedUrls), results);
    const cleaned = cleanCitations(correctedLesson, checks.blocks);
    items.replaceLesson(cleaned.lesson);
    lastChecked.set(lesson.key, cleaned.lesson);
    lastClaims.set(lesson.key, withKeptBlocks(results, cleaned.keptFrom));
  }

  const issues = [...input.issues.filter((issue) => !CODE_KINDS.has(issue.kind)), ...codeChecks(items.course, checks)];
  const questionsAtStart = new Map(courseQuestions(items.course).map((ref) => [`${ref.group}#${ref.index}`, ref]));
  const failures: RepairedCourse['failures'] = [];

  const rewriteLesson = async (key: string) => {
    const lesson = items.lesson(key);
    const brief = input.briefs.find((candidate) => candidate.lessons.some((entry) => entry.key === key));
    const briefLesson = brief?.lessons.find((entry) => entry.key === key);
    if (!lesson || !brief || !briefLesson) return;

    const passages = flaggedPassages(lesson, lastClaims.get(key) ?? []);
    if (!passages.length) return;

    const rewritten = await rewritePassages(caller, input.context, brief, briefLesson.title, passages, {
      signal: input.signal
    });
    const blocks: LessonBlock[] = lesson.blocks.flatMap((block, index) => {
      const passage = rewritten.get(index);

      return passage ? [...passage, ...itemImageBlocks(block)] : [block];
    });
    items.replaceLesson(withoutUnreadLinks({ ...lesson, blocks }, checks.allowedUrls));
  };

  const questionAt = (target: string): QuestionRef | null => {
    const { group, index } = parseQuestionTarget(target);
    const original = questionsAtStart.get(`${group}#${index}`);
    if (!original) return null;

    return { group, index, question: items.questionList(group)?.[index - 1] ?? original.question };
  };

  const briefsOfGroup = (group: string) => {
    const section = input.briefs.filter((brief) => brief.section.key === group);

    return section.length ? section : input.briefs;
  };

  const outcome = await repairLoop({
    issues: issues.filter((issue) => !REPORT_ONLY_KINDS.has(issue.kind)),
    concurrency: input.concurrency ?? DEFAULT_REPAIR_CONCURRENCY,
    limiter: input.limiter,
    signal: input.signal,
    repair: async (target, open) => {
      try {
        if (target.startsWith('lesson:')) {
          await rewriteLesson(target.slice('lesson:'.length));
          return;
        }

        const ref = questionAt(target);
        if (!ref) return;

        const problems = open.map((issue) => `${issue.kind}: ${issue.reason}`);
        const rewritten = await rewriteQuestion(caller, ref.question, briefsOfGroup(ref.group), problems, {
          finalQuiz: ref.group === 'final',
          signal: input.signal
        });
        const list = items.questionList(ref.group)!;
        const secondTrueFalse =
          rewritten?.type === 'true-false' &&
          list.some((question, position) => position !== ref.index - 1 && question.type === 'true-false');
        if (rewritten && !secondTrueFalse) list[ref.index - 1] = rewritten;
      } catch (error) {
        if (input.signal?.aborted || stopsChecking(error)) throw error;

        failures.push({ target, reason: reasonOf(error) });
      }
    },
    recheck: async (target) => {
      try {
        if (target.startsWith('lesson:')) {
          const lesson = items.lesson(target.slice('lesson:'.length))!;
          const check = await checkLesson(caller, lesson, checks, input.signal);
          const checkedLesson = corrected(lesson, check.results);
          lastClaims.set(lesson.key, check.results);
          lastChecked.set(lesson.key, checkedLesson);
          items.replaceLesson(checkedLesson);

          return check.issues.filter((issue) => !REPORT_ONLY_KINDS.has(issue.kind));
        }

        const ref = questionAt(target);

        return ref ? await checkQuestion(caller, ref, checks.blocks, input.signal) : [];
      } catch (error) {
        if (input.signal?.aborted || stopsChecking(error)) throw error;

        failures.push({ target, reason: reasonOf(error) });
        const checkedLesson = target.startsWith('lesson:') ? lastChecked.get(target.slice('lesson:'.length)) : null;
        if (checkedLesson) items.replaceLesson(checkedLesson);

        return [{ target, kind: 'unsupported-claim', reason: 'could not be checked again' }];
      }
    }
  });

  const removed = [
    ...removeFailing(items, outcome.removed, lastClaims),
    ...removeUncited(items, checks.blocks, hadText),
    ...removeEmptySections(items),
    ...removeOrphaned(items, preRepair)
  ];
  for (const lesson of items.lessons()) items.replaceLesson(withoutUnverifiedVideos(lesson, checks.allowedUrls));

  return {
    course: items.course,
    repaired: outcome.repaired,
    removed,
    correctedCitations,
    reported: issues.filter((issue) => REPORT_ONLY_KINDS.has(issue.kind)),
    failures
  };
}

function removeFailing(
  items: CourseItems,
  failing: Array<{ target: string; reason: string }>,
  lastClaims: ReadonlyMap<string, ClaimResult[]>
): RepairRemoval[] {
  const removed: RepairRemoval[] = [];
  const dropQuestions = new Map<string, Set<number>>();

  for (const { target, reason } of failing) {
    if (target.startsWith('question:')) {
      const { group, index } = parseQuestionTarget(target);
      dropQuestions.set(group, (dropQuestions.get(group) ?? new Set()).add(index));
      removed.push({ target, what: 'question', reason });
      continue;
    }

    const key = target.slice('lesson:'.length);
    const lesson = items.lesson(key);
    if (!lesson) continue;

    const ungrounded = new Set(
      (lastClaims.get(key) ?? []).filter((result) => !isGrounded(result)).map((result) => result.claim.blockIndex)
    );
    const kept = lesson.blocks.flatMap((block, index) => (ungrounded.has(index) ? itemImageBlocks(block) : [block]));
    if (kept.some(isTextBearing)) {
      if (ungrounded.size) {
        items.replaceLesson({ ...lesson, blocks: kept });
        removed.push({ target, what: 'blocks', reason });
      }
      continue;
    }

    removeLesson(items, key);
    removed.push({ target, what: 'lesson', reason });
  }

  for (const [group, indexes] of dropQuestions) {
    const list = items.questionList(group);
    if (!list) continue;

    const kept = list.filter((_, position) => !indexes.has(position + 1));
    list.splice(0, list.length, ...kept);
  }

  return removed;
}

function removeLesson(items: CourseItems, key: string): void {
  for (const section of items.course.sections) section.lessons = section.lessons.filter((entry) => entry.key !== key);
}

/**
 * Takes out what still cites nothing valid after repair (`cleanCitations`), and a lesson this leaves with no text; a
 * lesson that had no text when repair began (not in `hadText`) is left as it is.
 */
function removeUncited(items: CourseItems, blocks: BlockLookup, hadText: ReadonlySet<string>): RepairRemoval[] {
  return items.lessons().flatMap((lesson): RepairRemoval[] => {
    if (!hadText.has(lesson.key)) return [];

    const cleaned = cleanCitations(lesson, blocks).lesson;
    const target = `lesson:${lesson.key}`;
    if (!cleaned.blocks.some(isTextBearing)) {
      removeLesson(items, lesson.key);

      return [{ target, what: 'lesson', reason: 'no text citing its sources was left' }];
    }
    if (cleaned.blocks.length === lesson.blocks.length) return [];

    items.replaceLesson(cleaned);

    return [{ target, what: 'blocks', reason: 'they cite nothing in the sources' }];
  });
}

function removeEmptySections(items: CourseItems): RepairRemoval[] {
  const empty = items.course.sections.filter((section) => !section.lessons.length);
  items.course.sections = items.course.sections.filter((section) => section.lessons.length);

  return empty.map((section) => ({
    target: `section:${section.key}`,
    what: 'section' as const,
    reason: 'every lesson was removed'
  }));
}

/** Takes out questions no surviving lesson supports: everything they cite left with a removed lesson. */
function removeOrphaned(items: CourseItems, preRepair: PackageLesson[]): RepairRemoval[] {
  const removed: RepairRemoval[] = [];
  const orphans = orphanedQuestions(items.course, preRepair);
  const groups = new Map<string, Set<number>>();
  for (const ref of orphans) {
    const indexes = groups.get(ref.group) ?? new Set<number>();
    indexes.add(ref.index);
    groups.set(ref.group, indexes);
  }

  for (const [group, indexes] of groups) {
    const list = items.questionList(group);
    if (!list) continue;

    for (const position of [...indexes].sort((left, right) => left - right)) {
      removed.push({
        target: questionTarget(group, position),
        what: 'question',
        reason: 'its teaching left the course with its lesson'
      });
    }
    list.splice(0, list.length, ...list.filter((_, position) => !indexes.has(position + 1)));
  }

  return removed;
}

import { isTextBearing, type Citation, type LessonBlock, type PackageCourse } from '../package/schema';
import { checkAnswerKey, checkTermPairs, stopsChecking } from '../verify/answer-keys';
import { isGrounded, checkLessonClaims } from '../verify/claims';
import { withRetries } from '../verify/check-course';
import { lessonTarget, questionTarget, type BlockLookup, type StructuredCaller } from '../verify/types';
import { mapLimit } from '../util/map-limit';
import type { LessonQuestion, LessonTerm, Reinforcement } from './quizzes';
import type { CatalogueBlock, QuizCatalogueBlock } from './section-writer';

/** What the section quiz requests are asked to write for the lessons, from the quiz-authored entries of a catalogue. */
export function reinforcementAsk(catalogue: readonly CatalogueBlock[]): { questions: boolean; terms: boolean } {
  return {
    questions: catalogue.some((entry) => entry.by === 'quiz' && entry.from === 'question'),
    terms: catalogue.some((entry) => entry.by === 'quiz' && entry.from === 'pairs')
  };
}

/** The fewest verified terms of one lesson that make a deck. */
export const MIN_DECK_TERMS = 2;

export interface RemovedReinforcement {
  kind: 'question' | 'lesson' | 'section';
  target: string;
  reason: string;
}

export interface CheckedReinforcement {
  questions: LessonQuestion[];
  /** Each lesson's verified terms, two or more. */
  decks: Array<{ lessonKey: string; terms: LessonTerm[] }>;
  removed: RemovedReinforcement[];
}

const DEFAULT_CONCURRENCY = 24;

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The terms of a lesson as a lesson of one text block each, `term: meaning`, citing the blocks it cites. */
function termClaims(lessonKey: string, terms: LessonTerm[], citationsOf: (blockIds: string[]) => Citation[]) {
  return {
    key: lessonKey,
    title: lessonKey,
    sourceUrls: [],
    blocks: terms.map(
      (term): LessonBlock => ({
        type: 'text',
        html: `<p>${escapeHtml(term.term)}: ${escapeHtml(term.meaning)}</p>`,
        citations: citationsOf(term.supportBlockIds)
      })
    )
  };
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Checks what the quiz stage wrote for the lessons, as quiz questions are checked: each in-lesson question is solved
 * blind against the blocks it cites and its wrong options audited (`checkAnswerKey`); each lesson's terms, when it has
 * at least `MIN_DECK_TERMS`, are matched blind to their shuffled meanings (`checkTermPairs`) and each meaning is
 * checked as a claim against the blocks it cites, each check retried on its own. What fails, or cannot be checked after retries, is dropped and
 * listed; a lesson left with fewer than `MIN_DECK_TERMS` terms gets no deck, and a section whose quiz was written
 * without the ask is listed too. A spent budget or an unusable model rejects the check.
 */
export async function checkReinforcement(
  caller: StructuredCaller,
  reinforcement: Reinforcement,
  blocks: BlockLookup,
  citationsOf: (blockIds: string[]) => Citation[],
  options: { concurrency?: number; signal?: AbortSignal } = {}
): Promise<CheckedReinforcement> {
  const removed: RemovedReinforcement[] = (reinforcement.skippedSections ?? []).map((section) => ({
    kind: 'section',
    target: `section:${section.sectionKey}`,
    reason: `in-lesson questions and key terms not written: ${section.reason}`
  }));
  const questions: Array<LessonQuestion | null> = reinforcement.questions.map(() => null);
  const termsByLesson = new Map<string, LessonTerm[]>();
  for (const term of reinforcement.terms)
    termsByLesson.set(term.lessonKey, [...(termsByLesson.get(term.lessonKey) ?? []), term]);
  const decks: CheckedReinforcement['decks'] = [];
  const failed = (error: unknown) => {
    if (options.signal?.aborted) throw error;
    if (stopsChecking(error)) throw error;

    return `it could not be checked: ${reasonOf(error)}`;
  };

  const questionJobs = reinforcement.questions.map((entry, index) => async () => {
    const target = questionTarget(`lesson-${entry.lessonKey}`, 1);
    const problem = await withRetries(
      () =>
        checkAnswerKey(
          caller,
          entry.question,
          { group: `lesson-${entry.lessonKey}`, index: 1 },
          blocks,
          options.signal
        ),
      options.signal
    ).then((issues) => (issues.length ? issues.map((issue) => issue.reason).join('; ') : null), failed);
    if (problem) {
      removed.push({ kind: 'question', target, reason: `in-lesson question removed: ${problem}` });
      return;
    }

    questions[index] = entry;
  });
  const deckJobs = [...termsByLesson].map(([lessonKey, terms]) => async () => {
    const target = lessonTarget(lessonKey);
    if (terms.length < MIN_DECK_TERMS) {
      removed.push({ kind: 'lesson', target, reason: `key terms not made a deck: only ${terms.length} written` });
      return;
    }

    const lesson = termClaims(lessonKey, terms, citationsOf);
    const pairsCheck = withRetries(() => checkTermPairs(caller, terms, blocks, options.signal), options.signal);
    const claimsCheck = withRetries(
      () => checkLessonClaims(caller, lesson, blocks, { signal: options.signal }),
      options.signal
    );
    const [pairsOutcome, claimsOutcome] = await Promise.allSettled([pairsCheck, claimsCheck]);
    for (const outcome of [pairsOutcome, claimsOutcome]) {
      if (outcome.status === 'rejected' && stopsChecking(outcome.reason)) throw outcome.reason;
    }
    if (pairsOutcome.status === 'rejected' || claimsOutcome.status === 'rejected') {
      const failure = [pairsOutcome, claimsOutcome].find(
        (outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected'
      )!;
      removed.push({
        kind: 'lesson',
        target,
        reason: `key terms removed: it could not be checked: ${reasonOf(failure.reason)}`
      });
      return;
    }

    const matched = pairsOutcome.value;
    const claims = claimsOutcome.value;
    const verified = terms.flatMap((term, index) => {
      const results = claims.results.filter((result) => result.claim.blockIndex === index);
      const problem =
        matched[index] ??
        (!results.length
          ? 'its meaning is too short to check'
          : results.every(isGrounded)
            ? null
            : `its meaning is not stated by the blocks it cites: ${results.find((result) => !isGrounded(result))!.reason}`);
      if (problem) {
        removed.push({ kind: 'lesson', target, reason: `key term "${term.term}" removed: ${problem}` });

        return [];
      }

      const support = [
        ...new Set([
          ...term.supportBlockIds,
          ...results
            .filter((result) => result.verdict === 'supported-elsewhere')
            .flatMap((result) => result.sourceBlockIds)
        ])
      ];

      return [{ ...term, supportBlockIds: support }];
    });
    if (verified.length < MIN_DECK_TERMS) {
      removed.push({ kind: 'lesson', target, reason: `key terms not made a deck: ${verified.length} verified` });
      return;
    }

    decks.push({ lessonKey, terms: verified });
  });
  await mapLimit([...questionJobs, ...deckJobs], options.concurrency ?? DEFAULT_CONCURRENCY, (job) => job());

  return {
    questions: questions.filter((entry): entry is LessonQuestion => !!entry),
    decks: [...termsByLesson.keys()].flatMap((key) => decks.filter((deck) => deck.lessonKey === key)),
    removed
  };
}

/**
 * Where a block that reinforces teaching goes in a lesson: right after the last text-bearing block that cites one of
 * `supportBlockIds`, or after the last text-bearing block when none cites them or only the first does (an introduction
 * announces what the lesson then teaches), past the screenshots and videos that directly follow it; at the end when the
 * lesson has no text.
 */
export function reinforcementPosition(blocks: LessonBlock[], supportBlockIds: string[]): number {
  const support = new Set(supportBlockIds);
  const textual = blocks.flatMap((block, index) => (isTextBearing(block) ? [index] : []));
  const citing = textual.filter((index) => {
    const block = blocks[index];

    return isTextBearing(block) && block.citations.some((citation) => citation.blockIds.some((id) => support.has(id)));
  });
  const anchor =
    citing.length && citing[citing.length - 1] !== textual[0] ? citing[citing.length - 1] : textual[textual.length - 1];
  if (anchor === undefined) return blocks.length;

  let position = anchor + 1;
  while (position < blocks.length && (blocks[position].type === 'image' || blocks[position].type === 'video'))
    position += 1;

  return position;
}

function cites(blocks: LessonBlock[], supportBlockIds: string[]): boolean {
  const support = new Set(supportBlockIds);

  return blocks.some(
    (block) =>
      isTextBearing(block) && block.citations.some((citation) => citation.blockIds.some((id) => support.has(id)))
  );
}

/**
 * Puts the verified in-lesson questions and term decks into their lessons as blocks of the catalogue's quiz-authored
 * types, each at `reinforcementPosition`, a question before a deck at the same place. An item whose lesson is not in
 * the course, whose type the catalogue lacks, whose input the entry's `validate` rejects, that cites no block of the
 * sources, or whose blocks the lesson's text cited as `written` (before repair) but no longer cites, is left out and
 * listed.
 */
export function placeReinforcement(
  course: PackageCourse,
  checked: Pick<CheckedReinforcement, 'questions' | 'decks'>,
  catalogue: readonly CatalogueBlock[],
  citationsOf: (blockIds: string[]) => Citation[],
  written?: PackageCourse
): { course: PackageCourse; removed: RemovedReinforcement[]; placed: { questions: number; decks: number } } {
  const questionEntry = catalogue.find(
    (entry): entry is Extract<QuizCatalogueBlock, { from: 'question' }> =>
      entry.by === 'quiz' && entry.from === 'question'
  );
  const pairsEntry = catalogue.find(
    (entry): entry is Extract<QuizCatalogueBlock, { from: 'pairs' }> => entry.by === 'quiz' && entry.from === 'pairs'
  );
  const lessonsOf = (of: PackageCourse) =>
    new Map(of.sections.flatMap((section) => section.lessons.map((lesson) => [lesson.key, lesson] as const)));
  const lessons = lessonsOf(course);
  const writtenLessons = lessonsOf(written ?? course);
  const teachingLost = (lessonKey: string, supportBlockIds: string[]) => {
    const lesson = lessons.get(lessonKey);
    const writtenLesson = writtenLessons.get(lessonKey);

    return (
      !!lesson &&
      !!writtenLesson &&
      cites(writtenLesson.blocks, supportBlockIds) &&
      !cites(lesson.blocks, supportBlockIds)
    );
  };
  const removed: RemovedReinforcement[] = [];
  const placed = { questions: 0, decks: 0 };
  const items: Array<{
    lessonKey: string;
    supportBlockIds: string[];
    block: LessonBlock;
    kind: 'questions' | 'decks';
  }> = [];
  const add = (
    kind: 'questions' | 'decks',
    lessonKey: string,
    entry: QuizCatalogueBlock | undefined,
    input: (() => Record<string, unknown>) | null,
    supportBlockIds: string[],
    target: RemovedReinforcement
  ) => {
    const citations = citationsOf(supportBlockIds);
    const built = entry && input ? input() : null;
    const lesson = lessons.get(lessonKey);
    const problems = !lesson
      ? ['its lesson is not in the course']
      : !entry || !built
        ? ['the catalogue has no block type for it']
        : !citations.length
          ? ['it cites no block of the sources']
          : teachingLost(lessonKey, supportBlockIds)
            ? ['repair took out the text of its lesson that taught it']
            : entry.validate(built);
    if (problems.length) {
      removed.push({ ...target, reason: `${target.reason}: ${problems.join('; ')}` });
      return;
    }

    items.push({
      lessonKey,
      supportBlockIds,
      kind,
      block: { type: 'block', blockType: entry!.type, input: built!, citations }
    });
  };

  for (const entry of checked.questions) {
    const { prompt, options } = entry.question;
    add(
      'questions',
      entry.lessonKey,
      questionEntry,
      questionEntry ? () => questionEntry.fromQuestion({ prompt, options }) : null,
      entry.question.supportBlockIds,
      {
        kind: 'question',
        target: questionTarget(`lesson-${entry.lessonKey}`, 1),
        reason: 'in-lesson question not placed'
      }
    );
  }
  for (const deck of checked.decks) {
    const kept = deck.terms.filter((term) => !teachingLost(deck.lessonKey, term.supportBlockIds));
    const lost = deck.terms.length - kept.length;
    if (lost) {
      removed.push({
        kind: 'lesson',
        target: lessonTarget(deck.lessonKey),
        reason: `key terms deck not placed: repair took out the text that taught ${lost === 1 ? 'a term' : `${lost} terms`}`
      });
    }
    if (kept.length < MIN_DECK_TERMS) {
      if (!lost) {
        removed.push({
          kind: 'lesson',
          target: lessonTarget(deck.lessonKey),
          reason: 'key terms deck not placed: fewer than 2 verified terms are still taught'
        });
      }
      continue;
    }
    add(
      'decks',
      deck.lessonKey,
      pairsEntry,
      pairsEntry ? () => pairsEntry.fromPairs(kept.map(({ term, meaning }) => ({ term, meaning }))) : null,
      [...new Set(kept.flatMap((term) => term.supportBlockIds))],
      { kind: 'lesson', target: lessonTarget(deck.lessonKey), reason: 'key terms deck not placed' }
    );
  }
  if (!items.length) return { course, removed, placed };

  const sections = course.sections.map((section) => ({
    ...section,
    lessons: section.lessons.map((lesson) => {
      const own = items.filter((item) => item.lessonKey === lesson.key);
      if (!own.length) return lesson;

      const at = own.map((item) => ({ item, position: reinforcementPosition(lesson.blocks, item.supportBlockIds) }));
      const blocks = [...lesson.blocks];
      for (const { item, position } of [...at].reverse().sort((left, right) => right.position - left.position)) {
        blocks.splice(position, 0, item.block);
        placed[item.kind] += 1;
      }

      return { ...lesson, blocks };
    })
  }));

  return { course: { ...course, sections }, removed, placed };
}

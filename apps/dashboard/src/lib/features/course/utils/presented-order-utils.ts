import {
  getSeenPositions,
  parsePresentedOrder,
  type ExerciseAnswerKey,
  type PresentedOrder
} from '@cio/question-types';
import { t } from '$lib/utils/functions/translations';

type OrderedQuestion = {
  id?: number | string | null;
  order?: number | null;
  exerciseSectionId?: string | null;
  deletedAt?: unknown;
};

type OrderedSection = { id: string; order: number; deletedAt?: unknown };

/** The order recorded on a submission, or null when it has none. */
export function getSubmissionPresentedOrder(
  submission: { presentedOrder?: unknown } | null | undefined
): PresentedOrder | null {
  return parsePresentedOrder(submission?.presentedOrder);
}

/**
 * The order to show a past attempt in on the results screen: the order recorded on it, or else the written order
 * from the answer key. Null when neither is known.
 */
export function getAttemptResultsOrder(
  submission: { presentedOrder?: unknown } | null | undefined,
  answerKey: ExerciseAnswerKey | null | undefined
): PresentedOrder | null {
  const recordedOrder = getSubmissionPresentedOrder(submission);
  if (recordedOrder || !answerKey) return recordedOrder;

  const writtenQuestionIds = answerKey.questions.map((entry) => entry.questionId);

  return { questions: writtenQuestionIds, options: {} };
}

/**
 * "Seen as #n" labels by question id, numbered as the student saw them: within their section for a sectioned
 * exercise, across the whole exercise otherwise. Positions come from the recorded order, so a deleted question
 * leaves its gap and a question added after the attempt gets no label. Empty without a recorded order.
 */
export function getSeenAsBadges(
  questions: readonly OrderedQuestion[],
  order: PresentedOrder | null
): Record<string, string> {
  if (!order) return {};

  const hasSections = questions.some((question) => Boolean(question.exerciseSectionId));
  const recordedIndexById = new Map(order.questions.map((questionId, index) => [String(questionId), index]));
  const positions: Record<string, number> = {};

  if (!hasSections) {
    Object.assign(positions, getSeenPositions(questions, order));
  } else {
    const questionsBySection = new Map<string, OrderedQuestion[]>();
    for (const question of questions) {
      const sectionKey = question.exerciseSectionId ?? '';
      questionsBySection.set(sectionKey, [...(questionsBySection.get(sectionKey) ?? []), question]);
    }

    for (const [sectionKey, sectionQuestions] of questionsBySection.entries()) {
      const recordedIndices = sectionQuestions
        .map((question) => recordedIndexById.get(String(question.id)))
        .filter((index): index is number => index !== undefined);
      if (recordedIndices.length === 0) continue;

      const recordedOffset = order.sectionOffsets?.[sectionKey];
      const sectionBase = recordedOffset !== undefined ? recordedOffset : Math.min(...recordedIndices);
      for (const question of sectionQuestions) {
        const recordedIndex = recordedIndexById.get(String(question.id));
        if (recordedIndex !== undefined) positions[String(question.id)] = recordedIndex - sectionBase + 1;
      }
    }
  }

  const badges: Record<string, string> = {};
  for (const [questionId, position] of Object.entries(positions)) {
    badges[questionId] = t.get('course.navItem.lessons.exercises.all_exercises.seen_as', { number: position });
  }

  return badges;
}

function byOrder(left: { order?: number | null }, right: { order?: number | null }) {
  return (left.order ?? 0) - (right.order ?? 0);
}

/**
 * Maps question ids to their written number across the whole exercise: sections in order, questions in order inside
 * each section, then questions outside any section.
 */
export function getWrittenQuestionNumbers(
  questions: readonly OrderedQuestion[],
  sections: readonly OrderedSection[]
): Map<string, number> {
  const activeQuestions = questions.filter((question) => !question.deletedAt).sort(byOrder);
  const activeSections = sections.filter((section) => !section.deletedAt).sort(byOrder);
  const sectionIds = new Set(activeSections.map((section) => section.id));
  const sectionedQuestions = activeSections.flatMap((section) =>
    activeQuestions.filter((question) => question.exerciseSectionId === section.id)
  );
  const looseQuestions = activeQuestions.filter(
    (question) => !question.exerciseSectionId || !sectionIds.has(question.exerciseSectionId)
  );

  return new Map([...sectionedQuestions, ...looseQuestions].map((question, index) => [String(question.id), index + 1]));
}

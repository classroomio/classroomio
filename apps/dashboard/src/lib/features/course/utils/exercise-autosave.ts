import {
  applyPresentedOrder,
  isOptionShuffleQuestionType,
  isShuffleSafe,
  parsePresentedOrder,
  type PresentedOrder
} from '@cio/question-types';
import type { QuestionnaireMetaData } from '$features/course/components/exercise/store';
import type { Exercise } from '$features/course/utils/types';

function getExerciseAutosaveKey(exerciseId: string) {
  return `autosave-exercise-${exerciseId}`;
}

/** The take state saved in this browser for an exercise, or null when there is none or it cannot be read. */
export function readExerciseAutosave(exerciseId: string): Partial<QuestionnaireMetaData> | null {
  if (typeof localStorage === 'undefined') return null;

  try {
    const saved = JSON.parse(localStorage.getItem(getExerciseAutosaveKey(exerciseId)) ?? 'null');

    return saved && typeof saved === 'object' ? saved : null;
  } catch {
    return null;
  }
}

export function writeExerciseAutosave(exerciseId: string, metadata: QuestionnaireMetaData) {
  localStorage.setItem(getExerciseAutosaveKey(exerciseId), JSON.stringify(metadata));
}

export function clearExerciseAutosave(exerciseId: string) {
  localStorage.removeItem(getExerciseAutosaveKey(exerciseId));
}

/**
 * For a shuffled exercise, keeps the order of an attempt already in progress in this browser: the saved order is
 * re-applied to the fresh payload by id. Questions added since go last, in the fresh payload's order, and the
 * returned order describes exactly what is displayed. Without a saved attempt the payload's own order is kept.
 */
export function resumeSavedAttemptOrder(
  exercise: Exercise,
  exerciseId: string
): { exercise: Exercise; presentedOrder: PresentedOrder | null } {
  const freshOrder = parsePresentedOrder(exercise.presentedOrder);
  if (!freshOrder) return { exercise, presentedOrder: null };

  const savedOrder = parsePresentedOrder(readExerciseAutosave(exerciseId)?.presentedOrder);
  if (!savedOrder) return { exercise, presentedOrder: freshOrder };

  const freshQuestions = exercise.questions ?? [];
  const freshQuestionById = new Map(freshQuestions.map((question) => [String(question.id), question]));
  const optionsByQuestionId: Record<string, number[]> = { ...freshOrder.options };
  for (const [questionId, savedOptionIds] of Object.entries(savedOrder.options)) {
    const freshQuestion = freshQuestionById.get(questionId);
    const remainsShuffleSafe =
      freshQuestion !== undefined &&
      isOptionShuffleQuestionType(freshQuestion.questionTypeId) &&
      isShuffleSafe({ options: freshQuestion.options ?? [] });
    if (remainsShuffleSafe) optionsByQuestionId[questionId] = savedOptionIds;
  }

  const resumedOrder: PresentedOrder = {
    questions: savedOrder.questions,
    options: optionsByQuestionId
  };
  const questions = applyPresentedOrder(freshQuestions, resumedOrder);
  const displayedQuestionIds = questions.map((question) => Number(question.id)).filter(Number.isInteger);
  const displayedOptions: Record<string, number[]> = {};
  for (const question of questions) {
    const questionId = String(question.id);
    if (!resumedOrder.options[questionId] || !question.options) continue;

    displayedOptions[questionId] = question.options
      .map((option) => Number(option.id))
      .filter((optionId) => Number.isInteger(optionId));
  }

  return {
    exercise: { ...exercise, questions },
    presentedOrder: { questions: displayedQuestionIds, options: displayedOptions }
  };
}

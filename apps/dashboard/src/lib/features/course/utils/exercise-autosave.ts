import {
  applyPresentedOrder,
  isOptionShuffleQuestionType,
  isShuffleSafe,
  parsePresentedOrder,
  type PresentedOrder
} from '@cio/question-types';
import type { QuestionnaireMetaData } from '$features/course/components/exercise/store';
import type { Exercise } from '$features/course/utils/types';

function getExerciseAutosaveKey(exerciseId: string, profileId: string) {
  return `autosave-exercise-${exerciseId}-${profileId}`;
}

function getOwnerlessAutosaveKey(exerciseId: string) {
  return `autosave-exercise-${exerciseId}`;
}

const cachedAutosaveSnapshots = new Map<string, Partial<QuestionnaireMetaData> | null>();

if (typeof window !== 'undefined') {
  window.addEventListener('storage', () => {
    cachedAutosaveSnapshots.clear();
  });
}

/**
 * The take state this learner saved in this browser for an exercise, or null when there is none, it cannot be read
 * or the learner is not known.
 */
export function readExerciseAutosave(
  exerciseId: string,
  profileId: string | undefined
): Partial<QuestionnaireMetaData> | null {
  if (!profileId || typeof localStorage === 'undefined') return null;

  const scopedKey = getExerciseAutosaveKey(exerciseId, profileId);
  if (cachedAutosaveSnapshots.has(scopedKey)) {
    return cachedAutosaveSnapshots.get(scopedKey) ?? null;
  }

  try {
    const savedValue = localStorage.getItem(scopedKey);
    if (savedValue === null) {
      cachedAutosaveSnapshots.set(scopedKey, null);

      return null;
    }

    const saved = JSON.parse(savedValue);
    const snapshot = saved && typeof saved === 'object' ? saved : null;
    cachedAutosaveSnapshots.set(scopedKey, snapshot);

    return snapshot;
  } catch {
    cachedAutosaveSnapshots.set(scopedKey, null);

    return null;
  }
}

/** Saves the learner's take state in this browser. Does nothing when the learner is not known. */
export function writeExerciseAutosave(
  exerciseId: string,
  metadata: QuestionnaireMetaData,
  profileId: string | undefined
) {
  if (!profileId) return;

  const scopedKey = getExerciseAutosaveKey(exerciseId, profileId);

  localStorage.setItem(scopedKey, JSON.stringify(metadata));
  cachedAutosaveSnapshots.set(scopedKey, metadata);
}

/** Removes the learner's saved take state, and any ownerless one an older build left for the exercise. */
export function clearExerciseAutosave(exerciseId: string, profileId: string | undefined) {
  localStorage.removeItem(getOwnerlessAutosaveKey(exerciseId));
  if (!profileId) return;

  const scopedKey = getExerciseAutosaveKey(exerciseId, profileId);

  localStorage.removeItem(scopedKey);
  cachedAutosaveSnapshots.set(scopedKey, null);
}

function sectionDisplayKeys(exercise: Exercise, questions: readonly Exercise['questions'][number][]): string[] {
  const writtenKeys: string[] = [];
  for (const question of questions) {
    const sectionKey = question.exerciseSectionId ?? '';
    if (!writtenKeys.includes(sectionKey)) writtenKeys.push(sectionKey);
  }

  const sections = exercise.sections ?? [];
  if (sections.length === 0) return writtenKeys;

  const sectionIds = new Set(sections.map((section) => section.id));
  const orderedSectionIds = sections
    .map((section, index) => ({ id: section.id, order: section.order ?? index, index }))
    .sort((left, right) => left.order - right.order || left.index - right.index)
    .map((section) => section.id)
    .filter((sectionId) => writtenKeys.includes(sectionId));
  const unsectionedKey = writtenKeys.includes('') ? [''] : [];
  const otherWrittenKeys = writtenKeys.filter((sectionKey) => sectionKey !== '' && !sectionIds.has(sectionKey));

  return [...orderedSectionIds, ...otherWrittenKeys, ...unsectionedKey];
}

/**
 * Keeps the order of an attempt already in progress in this browser: the saved order is re-applied to the fresh
 * payload by id, including when shuffling was turned off after the attempt started, so the saved cursor still
 * points at the question it was saved on. Questions added since go last inside their section, in the fresh
 * payload's order, and the returned order describes exactly what is displayed in the student view. Without a
 * saved attempt the payload's own order is kept. Pass `restoreSavedOrder: false` for an editor payload, so a
 * learner draft in this browser never reorders it.
 */
export function resumeSavedAttemptOrder(
  exercise: Exercise,
  exerciseId: string,
  options?: { restoreSavedOrder?: boolean; profileId?: string }
): { exercise: Exercise; presentedOrder: PresentedOrder | null } {
  const freshOrder = parsePresentedOrder(exercise.presentedOrder);
  if (options?.restoreSavedOrder === false) return { exercise, presentedOrder: freshOrder };

  const savedOrder = parsePresentedOrder(readExerciseAutosave(exerciseId, options?.profileId)?.presentedOrder);
  if (!savedOrder && !freshOrder) return { exercise, presentedOrder: null };
  if (!savedOrder) return { exercise, presentedOrder: freshOrder };

  const freshQuestions = exercise.questions ?? [];
  const freshQuestionById = new Map(freshQuestions.map((question) => [String(question.id), question]));
  const optionsByQuestionId: Record<string, number[]> = { ...(freshOrder?.options ?? {}) };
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
  const displayKeys = sectionDisplayKeys(exercise, questions);
  const displayedQuestions = displayKeys.flatMap((sectionKey) =>
    questions.filter((question) => (question.exerciseSectionId ?? '') === sectionKey)
  );
  const displayedQuestionIds = displayedQuestions.map((question) => Number(question.id)).filter(Number.isInteger);
  const displayedOptions: Record<string, number[]> = {};
  for (const question of questions) {
    const questionId = String(question.id);
    if (!resumedOrder.options[questionId] || !question.options) continue;

    displayedOptions[questionId] = question.options
      .map((option) => Number(option.id))
      .filter((optionId) => Number.isInteger(optionId));
  }

  const hasSectionedQuestions = displayedQuestions.some((question) => Boolean(question.exerciseSectionId));
  const sectionOffsets: Record<string, number> = {};
  let runningOffset = 0;
  if (hasSectionedQuestions) {
    for (const sectionKey of displayKeys) {
      const sectionQuestionCount = displayedQuestions.filter(
        (question) => (question.exerciseSectionId ?? '') === sectionKey
      ).length;
      if (sectionQuestionCount === 0) continue;

      sectionOffsets[sectionKey] = runningOffset;
      runningOffset += sectionQuestionCount;
    }
  }

  return {
    exercise: { ...exercise, questions },
    presentedOrder: {
      questions: displayedQuestionIds,
      options: displayedOptions,
      ...(hasSectionedQuestions ? { sectionOffsets } : {})
    }
  };
}

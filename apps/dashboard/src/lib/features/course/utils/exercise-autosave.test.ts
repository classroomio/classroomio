import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { QuestionnaireMetaData } from '$features/course/components/exercise/store';
import type { Exercise } from './types';

const EXERCISE_ID = 'exercise-1';
const PROFILE_ID = 'learner-a';

function createStorage() {
  const values = new Map<string, string>();

  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key)
  };
}

function buildExercise(presentedOrder: unknown): Exercise {
  const exercise = {
    id: EXERCISE_ID,
    presentedOrder,
    questions: [
      {
        id: 2,
        order: 1,
        questionTypeId: 1,
        options: [
          { id: 21, label: 'b' },
          { id: 20, label: 'a' }
        ]
      },
      { id: 1, order: 2, questionTypeId: 1, options: [] }
    ]
  };

  return exercise as unknown as Exercise;
}

function saveAttempt(presentedOrder: unknown) {
  localStorage.setItem(`autosave-exercise-${EXERCISE_ID}-${PROFILE_ID}`, JSON.stringify({ presentedOrder }));
}

const loadExerciseAutosave = () => import('./exercise-autosave');
type ExerciseAutosaveModule = Awaited<ReturnType<typeof loadExerciseAutosave>>;

let readExerciseAutosave: ExerciseAutosaveModule['readExerciseAutosave'];
let writeExerciseAutosave: ExerciseAutosaveModule['writeExerciseAutosave'];
let resumeSavedAttemptOrder: ExerciseAutosaveModule['resumeSavedAttemptOrder'];

beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal('localStorage', createStorage());

  const exerciseAutosave = await loadExerciseAutosave();
  readExerciseAutosave = exerciseAutosave.readExerciseAutosave;
  writeExerciseAutosave = exerciseAutosave.writeExerciseAutosave;
  resumeSavedAttemptOrder = exerciseAutosave.resumeSavedAttemptOrder;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('readExerciseAutosave', () => {
  it('returns null for missing or unreadable saved state', () => {
    expect(readExerciseAutosave(EXERCISE_ID, PROFILE_ID)).toBeNull();

    localStorage.setItem(`autosave-exercise-${EXERCISE_ID}-learner-a`, '{not json');
    expect(readExerciseAutosave(EXERCISE_ID, 'learner-a')).toBeNull();
  });

  it('does not return a legacy exercise-only autosave to a profile', () => {
    const profileId = 'learner-a';
    const draft = { presentedOrder: { questions: [1, 2], options: { '2': [20, 21] } } };
    const serializedDraft = JSON.stringify(draft);
    localStorage.setItem(`autosave-exercise-${EXERCISE_ID}`, serializedDraft);

    expect(readExerciseAutosave(EXERCISE_ID, profileId)).toBeNull();
    expect(localStorage.getItem(`autosave-exercise-${EXERCISE_ID}`)).toBe(serializedDraft);
    expect(localStorage.getItem(`autosave-exercise-${EXERCISE_ID}-${profileId}`)).toBeNull();
  });

  it('never reads or writes an ownerless draft when no profile is known', () => {
    const legacyDraft = JSON.stringify({ presentedOrder: { questions: [2, 1], options: {} } });
    localStorage.setItem(`autosave-exercise-${EXERCISE_ID}`, legacyDraft);

    expect(readExerciseAutosave(EXERCISE_ID, undefined)).toBeNull();

    writeExerciseAutosave(EXERCISE_ID, { answers: {} } as unknown as QuestionnaireMetaData, undefined);
    expect(localStorage.getItem(`autosave-exercise-${EXERCISE_ID}`)).toBe(legacyDraft);

    const resumed = resumeSavedAttemptOrder(buildExercise({ questions: [1, 2], options: {} }), EXERCISE_ID);
    expect(resumed.presentedOrder).toEqual({ questions: [1, 2], options: {} });
  });

  it('returns the same snapshot on repeated reads even when storage is rewritten underneath', () => {
    const profileId = 'learner-a';
    const draft = { presentedOrder: { questions: [1, 2], options: { '2': [20, 21] } } };
    localStorage.setItem(`autosave-exercise-${EXERCISE_ID}-${profileId}`, JSON.stringify(draft));

    const firstRead = readExerciseAutosave(EXERCISE_ID, profileId);

    localStorage.setItem(
      `autosave-exercise-${EXERCISE_ID}-${profileId}`,
      JSON.stringify({ presentedOrder: { questions: [2, 1], options: {} } })
    );

    const secondRead = readExerciseAutosave(EXERCISE_ID, profileId);

    expect(firstRead).toEqual(draft);
    expect(secondRead).toBe(firstRead);
  });

  it('returns the written metadata after writeExerciseAutosave', () => {
    const profileId = 'learner-a';
    const metadata = { presentedOrder: { questions: [1, 2], options: { '2': [20, 21] } } };

    writeExerciseAutosave(EXERCISE_ID, metadata as unknown as QuestionnaireMetaData, profileId);

    expect(readExerciseAutosave(EXERCISE_ID, profileId)).toEqual(metadata);
    expect(localStorage.getItem(`autosave-exercise-${EXERCISE_ID}-${profileId}`)).toBe(JSON.stringify(metadata));
  });
});

describe('resumeSavedAttemptOrder', () => {
  it('keeps the payload as served when the exercise is not shuffled and nothing was saved', () => {
    const exercise = buildExercise(null);

    const resumed = resumeSavedAttemptOrder(exercise, EXERCISE_ID);

    expect(resumed.presentedOrder).toBeNull();
    expect(resumed.exercise).toBe(exercise);
  });

  it('keeps the saved attempt order when shuffling was turned off after the attempt started', () => {
    saveAttempt({ questions: [2, 1], options: { '2': [20, 21] } });

    const resumed = resumeSavedAttemptOrder(buildExercise(null), EXERCISE_ID, { profileId: PROFILE_ID });

    expect(resumed.exercise.questions?.map((question) => question.id)).toEqual([2, 1]);
    expect(resumed.presentedOrder).toEqual({ questions: [2, 1], options: { '2': [20, 21] } });
  });

  it('does not restore a saved order when restoration is disabled for an editor payload', () => {
    saveAttempt({ questions: [1, 2], options: { '2': [20, 21] } });
    const exercise = buildExercise(null);

    const resumed = resumeSavedAttemptOrder(exercise, EXERCISE_ID, { restoreSavedOrder: false, profileId: PROFILE_ID });

    expect(resumed.presentedOrder).toBeNull();
    expect(resumed.exercise).toBe(exercise);
  });

  it("does not restore another learner's saved order on a shared browser", () => {
    localStorage.setItem(
      `autosave-exercise-${EXERCISE_ID}-learner-a`,
      JSON.stringify({ presentedOrder: { questions: [1, 2], options: { '2': [20, 21] } } })
    );
    const freshExercise = buildExercise({ questions: [2, 1], options: {} });

    const resumedForOtherLearner = resumeSavedAttemptOrder(freshExercise, EXERCISE_ID, { profileId: 'learner-b' });
    const resumedForOwner = resumeSavedAttemptOrder(freshExercise, EXERCISE_ID, { profileId: 'learner-a' });

    expect(resumedForOtherLearner.presentedOrder).toEqual({ questions: [2, 1], options: {} });
    expect(resumedForOwner.presentedOrder).toEqual({ questions: [1, 2], options: { '2': [20, 21] } });
  });

  it('records resumed questions in section display order with recomputed section offsets', () => {
    saveAttempt({ questions: [1, 2], options: {}, sectionOffsets: { a: 0, b: 1 } });
    const exercise = {
      id: EXERCISE_ID,
      presentedOrder: { questions: [1, 2], options: {} },
      sections: [
        { id: 'a', order: 0 },
        { id: 'b', order: 1 }
      ],
      questions: [
        { id: 2, order: 2, questionTypeId: 1, exerciseSectionId: 'b', options: [] },
        { id: 3, order: 3, questionTypeId: 1, exerciseSectionId: 'a', options: [] },
        { id: 1, order: 1, questionTypeId: 1, exerciseSectionId: 'a', options: [] }
      ]
    };

    const resumed = resumeSavedAttemptOrder(exercise as unknown as Exercise, EXERCISE_ID, { profileId: PROFILE_ID });

    expect(resumed.presentedOrder).toEqual({ questions: [1, 3, 2], options: {}, sectionOffsets: { a: 0, b: 2 } });
  });

  it('records section offsets when the exercise has sections but every question is outside them', () => {
    saveAttempt({ questions: [1, 2], options: {}, sectionOffsets: { '': 0 } });
    const exercise = { ...buildExercise({ questions: [2, 1], options: {} }), sections: [{ id: 'a', order: 0 }] };

    const resumed = resumeSavedAttemptOrder(exercise as unknown as Exercise, EXERCISE_ID, { profileId: PROFILE_ID });

    expect(resumed.presentedOrder).toEqual({ questions: [1, 2], options: {}, sectionOffsets: { '': 0 } });
  });

  it('uses the fresh order when nothing was saved in this browser', () => {
    const resumed = resumeSavedAttemptOrder(buildExercise({ questions: [2, 1], options: {} }), EXERCISE_ID);

    expect(resumed.presentedOrder).toEqual({ questions: [2, 1], options: {} });
    expect(resumed.exercise.questions?.map((question) => question.id)).toEqual([2, 1]);
  });

  it('re-applies the order of the attempt already in progress', () => {
    saveAttempt({ questions: [1, 2], options: { '2': [20, 21] } });

    const resumed = resumeSavedAttemptOrder(buildExercise({ questions: [2, 1], options: {} }), EXERCISE_ID, {
      profileId: PROFILE_ID
    });
    const [firstQuestion, secondQuestion] = resumed.exercise.questions ?? [];

    expect(resumed.presentedOrder).toEqual({ questions: [1, 2], options: { '2': [20, 21] } });
    expect([firstQuestion.id, firstQuestion.order]).toEqual([1, 1]);
    expect([secondQuestion.id, secondQuestion.order]).toEqual([2, 2]);
    expect(secondQuestion.options?.map((option) => option.id)).toEqual([20, 21]);
  });

  it('reports exactly what is displayed when questions were added or removed since the attempt started', () => {
    saveAttempt({ questions: [9, 1, 2], options: { '9': [90, 91] } });
    const exercise = buildExercise({ questions: [2, 1], options: { '2': [21, 20] } });

    const resumed = resumeSavedAttemptOrder(
      { ...exercise, questions: [{ id: 3, order: 3, options: [] }, ...(exercise.questions ?? [])] } as Exercise,
      EXERCISE_ID,
      { profileId: PROFILE_ID }
    );

    expect(resumed.exercise.questions?.map((question) => question.id)).toEqual([1, 2, 3]);
    expect(resumed.presentedOrder).toEqual({ questions: [1, 2, 3], options: { '2': [21, 20] } });
  });

  it('records options added since the attempt started in their displayed order', () => {
    saveAttempt({ questions: [1, 2], options: { '2': [20, 21] } });
    const exercise = buildExercise({ questions: [2, 1], options: {} }) as unknown as {
      questions: Array<{ id: number; options: Array<{ id: number; label: string }> }>;
    };
    exercise.questions[0].options = [
      { id: 23, label: 'd' },
      { id: 21, label: 'b' },
      { id: 22, label: 'c' },
      { id: 20, label: 'a' }
    ];

    const resumed = resumeSavedAttemptOrder(exercise as unknown as Exercise, EXERCISE_ID, { profileId: PROFILE_ID });
    const resumedQuestion = (resumed.exercise.questions ?? []).find((question) => question.id === 2);

    expect(resumedQuestion?.options?.map((option) => option.id)).toEqual([20, 21, 23, 22]);
    expect(resumed.presentedOrder).toEqual({ questions: [1, 2], options: { '2': [20, 21, 23, 22] } });
  });

  it('does not restore a saved option order for options that are no longer shuffle-safe', () => {
    saveAttempt({ questions: [1, 2], options: { '2': [20, 21] } });
    const exercise = buildExercise({ questions: [2, 1], options: {} }) as unknown as {
      questions: Array<{ id: number; options: Array<{ id: number; label: string }> }>;
    };
    exercise.questions[0].options = [
      { id: 21, label: '2. b' },
      { id: 20, label: '1. a' }
    ];

    const resumed = resumeSavedAttemptOrder(exercise as unknown as Exercise, EXERCISE_ID, { profileId: PROFILE_ID });
    const resumedQuestion = (resumed.exercise.questions ?? []).find((question) => question.id === 2);

    expect(resumedQuestion?.options?.map((option) => option.id)).toEqual([21, 20]);
    expect(resumed.presentedOrder).toEqual({ questions: [1, 2], options: {} });
  });
});

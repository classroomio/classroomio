import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/core/services/exercise/exercise', () => ({ getExercise: vi.fn() }));
vi.mock('@cio/db/queries/group', () => ({ getUserCourseRole: vi.fn() }));

import { getExercise } from '@cio/core/services/exercise/exercise';
import { getExerciseForViewer } from '@cio/core/services/exercise/student-view';
import { getUserCourseRole } from '@cio/db/queries/group';
import { ROLE } from '@cio/utils/constants/roles';

const STRIPPED_FIELDS = ['correctValue', 'tolerance', 'acceptedAnswers', 'correctAnswers', 'distractors'];

function makeExercise(flags: { randomizeQuestionOrder: boolean; randomizeOptionOrder: boolean }) {
  const questions = [
    {
      id: 1,
      order: 1,
      title: 'Capital of France?',
      questionTypeId: 1,
      exerciseSectionId: null,
      settings: {},
      options: [
        { id: 10, label: 'Paris', value: null, isCorrect: true, settings: {} },
        { id: 11, label: 'Lyon', value: null, isCorrect: false, settings: {} },
        { id: 12, label: 'Nice', value: null, isCorrect: false, settings: {} }
      ]
    },
    {
      id: 2,
      order: 2,
      title: 'Water boils at 100°C.',
      questionTypeId: 4,
      exerciseSectionId: null,
      settings: { correctValue: true },
      options: [
        { id: 20, label: 'True', value: null, isCorrect: true, settings: {} },
        { id: 21, label: 'False', value: null, isCorrect: false, settings: {} }
      ]
    },
    {
      id: 3,
      order: 3,
      title: 'Square root of 49?',
      questionTypeId: 6,
      exerciseSectionId: null,
      settings: { correctValue: 7, tolerance: 0 },
      options: []
    },
    {
      id: 4,
      order: 4,
      title: 'Name the process plants use to make food.',
      questionTypeId: 5,
      exerciseSectionId: null,
      settings: { acceptedAnswers: 'photosynthesis' },
      options: []
    },
    {
      id: 5,
      order: 5,
      title: 'Fill in the bank.',
      questionTypeId: 11,
      exerciseSectionId: null,
      settings: { template: 'A ___ day', correctAnswers: ['sunny'], distractors: ['loud'] },
      options: []
    }
  ];

  return {
    id: 'exercise-1',
    title: 'Quiz',
    isComplete: false,
    ...flags,
    questions,
    sections: []
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('getExerciseForViewer', () => {
  it('gives an enrolled student a copy without the answer key and records the shuffle', async () => {
    vi.mocked(getExercise).mockResolvedValue(
      makeExercise({ randomizeQuestionOrder: true, randomizeOptionOrder: true }) as never
    );
    vi.mocked(getUserCourseRole).mockResolvedValue(ROLE.STUDENT);

    const exercise = await getExerciseForViewer({
      courseId: 'course-1',
      exerciseId: 'exercise-1',
      profileId: 'student-1',
      viaAutomationKey: false
    });
    const serialized = JSON.stringify(exercise.questions);

    expect(exercise.questions?.flatMap((question) => question.options).every((option) => !option.isCorrect)).toBe(true);
    for (const field of STRIPPED_FIELDS) {
      expect(serialized).not.toContain(`"${field}"`);
    }
    expect(exercise.presentedOrder?.questions.slice().sort()).toEqual([1, 2, 3, 4, 5]);
    expect(exercise.presentedOrder?.questions).toEqual(exercise.questions?.map((question) => question.id));
  });

  it('still strips the key for a student when the exercise does not shuffle', async () => {
    vi.mocked(getExercise).mockResolvedValue(
      makeExercise({ randomizeQuestionOrder: false, randomizeOptionOrder: false }) as never
    );
    vi.mocked(getUserCourseRole).mockResolvedValue(ROLE.STUDENT);

    const exercise = await getExerciseForViewer({
      courseId: 'course-1',
      exerciseId: 'exercise-1',
      profileId: 'student-1',
      viaAutomationKey: false
    });

    expect(exercise.presentedOrder).toBeNull();
    expect(exercise.questions?.map((question) => question.id)).toEqual([1, 2, 3, 4, 5]);
    expect(JSON.stringify(exercise.questions)).not.toContain('"correctValue"');
  });

  it.each([
    ['a tutor', ROLE.TUTOR, false],
    ['an admin', ROLE.ADMIN, false],
    ['someone outside the course', null, false],
    ['an automation key', ROLE.STUDENT, true]
  ])('gives %s the written order and the answer key', async (_, roleId, viaAutomationKey) => {
    const written = makeExercise({ randomizeQuestionOrder: true, randomizeOptionOrder: true });
    vi.mocked(getExercise).mockResolvedValue(written as never);
    vi.mocked(getUserCourseRole).mockResolvedValue(roleId);

    const exercise = await getExerciseForViewer({
      courseId: 'course-1',
      exerciseId: 'exercise-1',
      profileId: 'profile-1',
      viaAutomationKey
    });

    expect(exercise).toEqual({ ...written, presentedOrder: null });
  });
});

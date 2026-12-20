import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getExercise: vi.fn(),
  getGroupMemberIdByCourseAndProfile: vi.fn(),
  listSubmissionsByExercise: vi.fn()
}));

vi.mock('@cio/core/services/exercise/exercise', () => ({ getExercise: mocks.getExercise }));
vi.mock('@cio/db/queries/group', () => ({
  getGroupMemberIdByCourseAndProfile: mocks.getGroupMemberIdByCourseAndProfile
}));
vi.mock('./submission', () => ({ listSubmissionsByExercise: mocks.listSubmissionsByExercise }));

import { listLearnerExerciseAttempts } from './learner-attempts';

const GRADED = 3;

function submission(overrides: Record<string, unknown>) {
  return {
    id: 'submission-1',
    statusId: GRADED,
    total: 4,
    feedback: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    returnedAt: null,
    answers: [],
    ...overrides
  };
}

describe('listLearnerExerciseAttempts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getExercise.mockResolvedValue({
      questions: [{ id: 1, points: 10, deletedAt: null }],
      completionPolicy: 'submitted',
      passThreshold: null,
      allowMultipleAttempts: false
    });
    mocks.getGroupMemberIdByCourseAndProfile.mockResolvedValue('member-1');
  });

  it('blocks another attempt when one-attempt exercises already have a submission', async () => {
    mocks.listSubmissionsByExercise.mockResolvedValue([submission({})]);

    const result = await listLearnerExerciseAttempts('course-1', 'exercise-1', 'profile-1');

    expect(result.attempts[0]?.outcome).toBe('graded');
    expect(result.canRetake).toBe(false);
  });

  it('marks a returned submission and allows another attempt even on one-attempt exercises', async () => {
    mocks.listSubmissionsByExercise.mockResolvedValue([
      submission({ returnedAt: '2026-12-02T10:00:00.000Z', feedback: 'Add a source for the second answer.' })
    ]);

    const result = await listLearnerExerciseAttempts('course-1', 'exercise-1', 'profile-1');

    expect(result.attempts[0]?.outcome).toBe('returned');
    expect(result.attempts[0]?.feedback).toBe('Add a source for the second answer.');
    expect(result.canRetake).toBe(true);
  });

  it('only lets the latest attempt decide, so a returned attempt followed by a new one blocks again', async () => {
    mocks.listSubmissionsByExercise.mockResolvedValue([
      submission({ id: 'submission-1', returnedAt: '2026-12-02T10:00:00.000Z' }),
      submission({ id: 'submission-2', statusId: 1, createdAt: '2026-12-03T10:00:00.000Z' })
    ]);

    const result = await listLearnerExerciseAttempts('course-1', 'exercise-1', 'profile-1');

    expect(result.attempts.map((attempt) => attempt.outcome)).toEqual(['returned', 'awaiting_grade']);
    expect(result.canRetake).toBe(false);
  });
});

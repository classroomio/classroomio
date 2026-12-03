import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ErrorCodes } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';

import { exerciseInCourseMiddleware } from './exercise-in-course';

const mocks = vi.hoisted(() => ({
  getExerciseById: vi.fn(),
  resolveExerciseCourseId: vi.fn()
}));

vi.mock('@cio/db/queries/exercise', () => ({
  getExerciseById: (exerciseId: string) => mocks.getExerciseById(exerciseId)
}));

vi.mock('@cio/core/services/exercise/exercise', () => ({
  resolveExerciseCourseId: (exercise: unknown) => mocks.resolveExerciseCourseId(exercise)
}));

const COURSE_A = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
const COURSE_B = '9a1c3e5f-2b4d-4f6a-8c0e-1d3f5a7b9c2e';
const EXERCISE_ID = 'b2f0a5d4-8c1e-4a6b-9d3f-2e7c8a1b4d5e';

function buildApp() {
  return new Hono().put('/course/:courseId/exercise/:exerciseId', exerciseInCourseMiddleware, (c) =>
    c.json({ success: true })
  );
}

describe('exerciseInCourseMiddleware', () => {
  beforeEach(() => {
    mocks.getExerciseById.mockReset();
    mocks.resolveExerciseCourseId.mockReset();
  });

  it('allows an exercise that belongs to the course in the URL', async () => {
    mocks.getExerciseById.mockResolvedValue({ id: EXERCISE_ID });
    mocks.resolveExerciseCourseId.mockResolvedValue(COURSE_A);

    const response = await buildApp().request(`/course/${COURSE_A}/exercise/${EXERCISE_ID}`, { method: 'PUT' });

    expect(response.status).toBe(200);
  });

  it('rejects an exercise from another course', async () => {
    mocks.getExerciseById.mockResolvedValue({ id: EXERCISE_ID });
    mocks.resolveExerciseCourseId.mockResolvedValue(COURSE_B);

    const response = await buildApp().request(`/course/${COURSE_A}/exercise/${EXERCISE_ID}`, { method: 'PUT' });

    expect(response.status).toBe(404);
    expect((await response.json()).code).toBe(ErrorCodes.EXERCISE_NOT_FOUND);
  });

  it('rejects an exercise that does not exist', async () => {
    mocks.getExerciseById.mockResolvedValue(null);

    const response = await buildApp().request(`/course/${COURSE_A}/exercise/${EXERCISE_ID}`, { method: 'PUT' });

    expect(response.status).toBe(404);
    expect(mocks.resolveExerciseCourseId).not.toHaveBeenCalled();
  });
});

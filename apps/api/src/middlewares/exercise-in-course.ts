import { Context, Next } from 'hono';

import { ErrorCodes } from '@api/utils/errors';
import { invalidIdResponse } from '@api/utils/id-validation';
import { isValidUuid } from '@cio/utils/validation';
import { getExerciseById } from '@cio/db/queries/exercise';
import { resolveExerciseCourseId } from '@cio/core/services/exercise/exercise';

/**
 * Rejects requests whose `:exerciseId` does not belong to the route's `:courseId`.
 * Apply after the course role middleware, which authorizes the course in the URL.
 */
export const exerciseInCourseMiddleware = async (c: Context, next: Next) => {
  try {
    const courseId = c.req.param('courseId');
    const exerciseId = c.req.param('exerciseId');

    if (exerciseId && !isValidUuid(exerciseId)) {
      return invalidIdResponse(c, 'exercise');
    }

    const exercise = exerciseId ? await getExerciseById(exerciseId) : null;
    const exerciseCourseId = exercise ? await resolveExerciseCourseId(exercise) : null;

    if (courseId && exerciseCourseId === courseId) {
      return next();
    }

    return c.json({ success: false, error: 'Exercise not found', code: ErrorCodes.EXERCISE_NOT_FOUND }, 404);
  } catch (error) {
    console.error('Error in exerciseInCourseMiddleware:', error);
    return c.json({ success: false, error: 'Failed to verify exercise', code: ErrorCodes.INTERNAL_ERROR }, 500);
  }
};

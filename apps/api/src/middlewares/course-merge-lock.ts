import type { Context } from 'hono';

import { ErrorCodes } from '@api/utils/errors';
import { findBusyMergeForCourses } from '@cio/db/queries/course';

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** A 423 response for a write to a course a merge is queuing, running or undoing; null when the request may go on. */
export async function courseMergeLockResponse(c: Context, courseId: string) {
  if (READ_METHODS.has(c.req.method) || !(await findBusyMergeForCourses([courseId]))) return null;

  return c.json(
    {
      success: false,
      error: 'This course is being merged. Try again when the merge finishes.',
      code: ErrorCodes.COURSE_MERGE_IN_PROGRESS
    },
    423
  );
}

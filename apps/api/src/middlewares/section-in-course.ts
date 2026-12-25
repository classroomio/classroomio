import { Context, Next } from 'hono';

import { ErrorCodes } from '@api/utils/errors';
import { invalidIdResponse } from '@api/utils/id-validation';
import { isValidUuid } from '@cio/utils/validation';
import { getCourseSectionById } from '@cio/db/queries/course';

/**
 * Rejects requests whose `:sectionId` does not belong to the route's `:courseId`.
 * Apply after the course role middleware, which authorizes the course in the URL.
 */
export const sectionInCourseMiddleware = async (c: Context, next: Next) => {
  try {
    const courseId = c.req.param('courseId');
    const sectionId = c.req.param('sectionId');

    if (sectionId && !isValidUuid(sectionId)) {
      return invalidIdResponse(c, 'section');
    }

    const section = sectionId ? await getCourseSectionById(sectionId) : null;

    if (section && courseId && section.courseId === courseId) {
      return next();
    }

    return c.json(
      { success: false, error: 'Course section not found', code: ErrorCodes.COURSE_SECTION_NOT_FOUND },
      404
    );
  } catch (error) {
    console.error('Error in sectionInCourseMiddleware:', error);
    return c.json({ success: false, error: 'Failed to verify section', code: ErrorCodes.INTERNAL_ERROR }, 500);
  }
};

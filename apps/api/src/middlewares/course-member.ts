import { Context, Next } from 'hono';

import { type ApiErrorResponse, ErrorCodes, handleError } from '@api/utils/errors';
import { invalidIdResponse } from '@api/utils/id-validation';
import { isValidUuid } from '@cio/utils/validation';
import { canProfileOpenCourse } from '@api/services/course/access';

/**
 * Middleware to check if the authenticated user is a member of a course's group
 * Requires authMiddleware to be applied first
 * Extracts courseId from request params, query, or body
 */
export const courseMemberMiddleware = async (c: Context, next: Next): Promise<void | ApiErrorResponse> => {
  try {
    const user = c.get('user') as { id: string } | undefined;

    if (!user) {
      return c.json(
        {
          success: false,
          error: 'Unauthorized',
          code: ErrorCodes.UNAUTHORIZED
        },
        401
      );
    }

    const courseId = c.req.param('courseId') || c.req.query('courseId');

    if (!courseId) {
      return c.json(
        {
          success: false,
          error: 'Course ID is required',
          code: 'COURSE_ID_REQUIRED'
        },
        400
      );
    }

    if (!isValidUuid(courseId)) {
      return invalidIdResponse(c, 'course');
    }

    const isAllowed = await canProfileOpenCourse(courseId, user.id);
    if (isAllowed) {
      return next();
    }

    return c.json(
      {
        success: false,
        error: 'You must be a member of this course to perform this action',
        code: ErrorCodes.ORG_TEAM_NOT_AUTHORIZED
      },
      403
    );
  } catch (error) {
    return handleError(c, error, 'Failed to verify course membership', 'COURSE_MEMBER_CHECK_FAILED');
  }
};

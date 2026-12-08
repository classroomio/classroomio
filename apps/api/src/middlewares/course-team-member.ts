import { Context, Next } from 'hono';

import { type ApiErrorResponse, ErrorCodes } from '@api/utils/errors';
import { invalidIdResponse } from '@api/utils/id-validation';
import { isValidUuid } from '@cio/utils/validation';
import { isCourseTeamMemberOrOrgAdmin } from '@cio/db/queries/group';

/**
 * Middleware to check if the authenticated user is a team member (ADMIN or TUTOR) of a course
 * Also allows organization admins
 * Requires authMiddleware to be applied first
 * Extracts courseId from request params
 */
export const courseTeamMemberMiddleware = async (c: Context, next: Next): Promise<void | ApiErrorResponse> => {
  try {
    const user = c.get('user');
    if (!user) {
      return c.json(
        {
          success: false,
          error: 'Unauthorized',
          code: 'UNAUTHORIZED'
        },
        401
      );
    }

    const courseId = c.req.param('courseId');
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

    // Check if user is a team member (ADMIN or TUTOR) or org admin
    const isAllowed = await isCourseTeamMemberOrOrgAdmin(courseId, user.id);
    if (isAllowed) {
      return next();
    }

    return c.json(
      {
        success: false,
        error: 'Unauthorized',
        code: ErrorCodes.UNAUTHORIZED
      },
      403
    );
  } catch (error) {
    console.error('Error in courseTeamMemberMiddleware:', error);
    return c.json(
      {
        success: false,
        error: 'Unauthorized',
        code: ErrorCodes.UNAUTHORIZED
      },
      500
    );
  }
};

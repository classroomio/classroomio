import { Context, Next } from 'hono';

import { type ApiErrorResponse, ErrorCodes } from '@api/utils/errors';
import { invalidIdResponse } from '@api/utils/id-validation';
import { isValidUuid } from '@cio/utils/validation';
import { getCohortMemberRole, isOrgAdminByCohortId } from '@cio/db/queries/cohort';
import { ROLE } from '@cio/utils/constants';

/**
 * Allows only a cohort admin or an organization admin; cohort tutors are rejected.
 * Guards cohort settings changes and deletion.
 */
export const cohortAdminMiddleware = async (c: Context, next: Next): Promise<void | ApiErrorResponse> => {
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

    const cohortId = c.req.param('cohortId');
    if (!cohortId) {
      return c.json(
        {
          success: false,
          error: 'Cohort ID is required',
          code: 'COHORT_ID_REQUIRED'
        },
        400
      );
    }

    if (!isValidUuid(cohortId)) {
      return invalidIdResponse(c, 'cohort');
    }

    const [roleId, isOrgAdmin] = await Promise.all([
      getCohortMemberRole(cohortId, user.id),
      isOrgAdminByCohortId(cohortId, user.id)
    ]);

    if (roleId === ROLE.ADMIN || isOrgAdmin) {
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
    console.error('Error in cohortAdminMiddleware:', error);
    return c.json(
      {
        success: false,
        error: 'Failed to verify cohort admin membership',
        code: 'COHORT_ADMIN_CHECK_FAILED'
      },
      500
    );
  }
};

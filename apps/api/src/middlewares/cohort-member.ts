import { Context, Next } from 'hono';

import { type ApiErrorResponse, AppError, ErrorCodes, handleError } from '@api/utils/errors';
import { assertCohortOpenToViewer } from '@api/services/account/student-lock';
import { invalidIdResponse } from '@api/utils/id-validation';
import { isValidUuid } from '@cio/utils/validation';
import { isOrgAdminByCohortId, isCohortMember } from '@cio/db/queries/cohort';

/**
 * Middleware to check if the authenticated user is a member of the cohort
 * or an org admin for the cohort's organization.
 */
export const cohortMemberMiddleware = async (c: Context, next: Next): Promise<void | ApiErrorResponse> => {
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

    const [member, isOrgAdmin] = await Promise.all([
      isCohortMember(cohortId, user.id),
      isOrgAdminByCohortId(cohortId, user.id)
    ]);

    if (member || isOrgAdmin) {
      await assertCohortOpenToViewer(cohortId, c.get('orgRoles') as Record<string, number> | undefined);

      return next();
    }

    return c.json(
      {
        success: false,
        error: 'You must be a member of this cohort to perform this action',
        code: ErrorCodes.COHORT_FORBIDDEN
      },
      403
    );
  } catch (error) {
    if (error instanceof AppError) {
      return handleError(c, error, 'Failed to verify cohort membership');
    }

    console.error('Error in cohortMemberMiddleware:', error);
    return c.json(
      {
        success: false,
        error: 'Failed to verify cohort membership',
        code: ErrorCodes.COHORT_MEMBER_CHECK_FAILED
      },
      500
    );
  }
};

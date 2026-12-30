import { Context, Next } from 'hono';

import { type ApiErrorResponse, ErrorCodes } from '@api/utils/errors';
import { isCourseTeacherInOrg } from '@cio/db/queries/group';
import { ROLE } from '@cio/utils/constants';

/**
 * Admits an ADMIN or TUTOR of the organization in the 'cio-org-id' header, and any other member who teaches at least
 * one of its courses. Requires authMiddleware first. Stores `userRole`, the role in the organization, and `orgId`.
 */
export const orgTeacherMiddleware = async (c: Context, next: Next): Promise<void | ApiErrorResponse> => {
  try {
    const user = c.get('user');
    if (!user) {
      return c.json({ success: false, error: 'Unauthorized', code: ErrorCodes.UNAUTHORIZED }, 401);
    }

    const orgId = c.req.header('cio-org-id');
    if (!orgId) {
      return c.json({ success: false, error: 'Organization ID is required', code: 'ORG_ID_REQUIRED' }, 400);
    }

    const orgRoles = (c.get('orgRoles') as Record<string, number> | undefined) ?? {};
    const roleId = orgRoles[orgId];
    const isOrgTeamMember = roleId === ROLE.ADMIN || roleId === ROLE.TUTOR;
    const isAllowed = isOrgTeamMember || (roleId !== undefined && (await isCourseTeacherInOrg(orgId, user.id)));

    if (!isAllowed) {
      return c.json(
        {
          success: false,
          error: 'Only people who teach in this organization can perform this action',
          code: ErrorCodes.ORG_TEAM_NOT_AUTHORIZED
        },
        403
      );
    }

    c.set('userRole', roleId);
    c.set('orgId', orgId);

    await next();
  } catch (error) {
    console.error('Error in orgTeacherMiddleware:', error);
    return c.json({ success: false, error: 'Failed to verify teaching role', code: ErrorCodes.INTERNAL_ERROR }, 500);
  }
};

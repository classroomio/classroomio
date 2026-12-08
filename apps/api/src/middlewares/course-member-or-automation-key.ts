import { Context, Next } from 'hono';
import type { TOrganizationApiKeyScope } from '@cio/utils/validation/organization';

import { type ApiErrorResponse, ErrorCodes } from '@api/utils/errors';
import { invalidIdResponse } from '@api/utils/id-validation';
import { isValidUuid } from '@cio/utils/validation';
import { organizationApiKeyHasScopes } from '@api/services/organization/automation-key';
import { getCourseOrganizationId } from '@cio/db/queries/tag';
import { courseMemberMiddleware } from './course-member';

export const courseMemberOrAutomationKeyMiddleware = (requiredScopes: readonly TOrganizationApiKeyScope[] = []) =>
  async function courseMemberOrAutomationKey(c: Context, next: Next) {
    try {
      const automationKey = c.get('automationKey');

      if (!automationKey) {
        return courseMemberMiddleware(c, next);
      }

      if (!organizationApiKeyHasScopes(automationKey.scopes ?? [], requiredScopes)) {
        return c.json(
          {
            success: false,
            error: 'Automation key is missing required scopes',
            code: ErrorCodes.FORBIDDEN
          },
          403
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

      const courseOrgId = await getCourseOrganizationId(courseId);
      if (!courseOrgId) {
        return c.json(
          {
            success: false,
            error: 'Course not found',
            code: ErrorCodes.COURSE_NOT_FOUND
          },
          404
        );
      }

      if (courseOrgId !== automationKey.organizationId) {
        return c.json(
          {
            success: false,
            error: 'Invalid permissions',
            code: ErrorCodes.UNAUTHORIZED
          },
          403
        );
      }

      c.set('orgId', automationKey.organizationId);
      c.set('actorId', automationKey.createdByProfileId);

      return next();
    } catch (error) {
      console.error('Error in courseMemberOrAutomationKeyMiddleware:', error);
      return c.json(
        {
          success: false,
          error: 'Failed to verify course access',
          code: 'COURSE_MEMBER_CHECK_FAILED'
        },
        500
      );
    }
  };

import {
  ZPublicApiCourseParam,
  ZPublicApiEnrollCourseStudent,
  ZPublicApiEnrollCourseStudentResponse
} from '@cio/utils/validation/public-api';
import { describeRoute, validator } from 'hono-openapi';

import { enrollCourseStudentService } from '@api/services/v1/courses/enrollments';
import { toAutomationPrincipal } from '@api/utils/automation-principal';
import { getEventSource } from '@api/utils/event-source';
import { handlePublicApiError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';
import { errorResponses, itemResponse, jsonResponse } from '@api/utils/openapi/responses';
import { COURSE_TEAM_RULE, inviteRateLimitUnavailableResponse } from './docs';

export const v1CourseEnrollmentsRouter = new Hono().post(
  '/',
  describeRoute({
    description: `Enroll a student by email, or add the course to their organization invite if not joined. activate: true enrolls them at once; ${COURSE_TEAM_RULE}.`,
    tags: ['Course Members'],
    responses: {
      200: jsonResponse(
        'status says whether the student was enrolled, activated, invited, or already was; inviteId is the organization invite that carries the course',
        itemResponse(ZPublicApiEnrollCourseStudentResponse)
      ),
      400: errorResponses.badRequest,
      401: errorResponses.unauthorized,
      403: {
        description:
          'Missing the course:member:write scope, the actor cannot manage this course, activate was set by a non-admin, or the student limit is reached (UPGRADE_REQUIRED)'
      },
      404: { description: 'Course not found' },
      409: {
        description:
          'The email belongs to an admin or tutor, or has a pending staff invite (STAFF_CANNOT_ENROLL), or an archived member (ORG_MEMBER_ARCHIVED)'
      },
      429: {
        description:
          'This student needed a new invite, but the key creator already made 60 invite requests for this course in the past hour; or an MCP key hit its rate limit'
      },
      500: { description: 'The invite was saved but its email could not be queued; retry to send it' },
      503: inviteRateLimitUnavailableResponse
    }
  }),
  validator('param', ZPublicApiCourseParam),
  validator('json', ZPublicApiEnrollCourseStudent),
  async (c) => {
    try {
      const orgId = c.get('orgId')!;
      const actorId = c.get('actorId');
      const params = c.req.valid('param');
      const payload = c.req.valid('json');
      const principal = toAutomationPrincipal(c.get('automationKey'), c.get('oauthClientId'));
      const enrollment = await enrollCourseStudentService(
        orgId,
        actorId,
        params,
        payload,
        principal,
        getEventSource(c)
      );

      return c.json({ success: true, data: enrollment }, 200);
    } catch (error) {
      return handlePublicApiError(c, error, 'Failed to enroll student');
    }
  }
);

import { ZPublicApiCourseBuildResponse, ZPublicApiRetryCourseBuildResponse } from '@cio/utils/validation/public-api';
import {
  getPublicApiCourseBuildService,
  retryPublicApiCourseBuildService
} from '@api/services/v1/organization/course-build';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute } from 'hono-openapi';
import { errorResponses, itemResponse, jsonResponse, nullableItemResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from '../courses/docs';
import { COURSE_BUILD_TAG, ORG_ADMIN_RULE, organizationForbiddenResponse } from './docs';

const CourseBuildResponse = nullableItemResponse(ZPublicApiCourseBuildResponse);

export const v1CourseBuildRouter = new Hono()
  .get(
    '/',
    describeRoute({
      description: `Get the latest website course build, or null when the organization has none; ${ORG_ADMIN_RULE}.`,
      tags: [COURSE_BUILD_TAG],
      responses: {
        200: jsonResponse('The latest course build', CourseBuildResponse),
        401: errorResponses.unauthorized,
        403: organizationForbiddenResponse('organization:read'),
        429: mcpRateLimitResponse
      }
    }),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const build = await getPublicApiCourseBuildService(orgId, actorId);

        return c.json({ success: true, data: build }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to fetch the course build');
      }
    }
  )
  .post(
    '/retry',
    describeRoute({
      description: `Start a new build with the scope of the latest one, when it failed or found nothing to build; ${ORG_ADMIN_RULE}.`,
      tags: [COURSE_BUILD_TAG],
      responses: {
        201: jsonResponse('The new build', itemResponse(ZPublicApiRetryCourseBuildResponse)),
        401: errorResponses.unauthorized,
        403: organizationForbiddenResponse('organization:write'),
        404: { description: 'No course build to retry' },
        409: {
          description:
            'The latest build is still running, already created courses, or website course building is unavailable'
        },
        429: { description: 'Too many course builds today, or the MCP rate limit was hit' }
      }
    }),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const build = await retryPublicApiCourseBuildService(orgId, actorId);

        return c.json({ success: true, data: build }, 201);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to retry the course build');
      }
    }
  );

import { ZPublicApiLearningPathParam } from '@cio/utils/validation/public-api';
import { getPublicApiLearningPathAnalyticsService } from '@api/services/v1/learning-paths';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { errorResponses } from '@api/utils/openapi/responses';
import { describeRoute, validator } from 'hono-openapi';

import {
  ANALYTICS_CACHE_CONTROL,
  ANALYTICS_RATE_LIMIT_UNAVAILABLE_RESPONSE,
  ORG_ANALYTICS_TAG
} from '../analytics/docs';
import { analyticsSnapshotRateLimit } from '../analytics/rate-limits';
import {
  PATH_TEAM_RULE,
  PathAnalyticsResponseSchema,
  learningPathForbiddenResponses,
  learningPathNotFoundResponse
} from './docs';

export const v1LearningPathAnalyticsRouter = new Hono().get(
  '/:pathId/analytics',
  describeRoute({
    description: `Get a path's analytics: completion summary, funnel of published courses, stuck lessons and exercises, and every member still in the path; ${PATH_TEAM_RULE}.`,
    tags: [ORG_ANALYTICS_TAG],
    responses: {
      200: {
        description: 'Analytics returned successfully',
        content: { 'application/json': { schema: PathAnalyticsResponseSchema } }
      },
      400: errorResponses.badRequest,
      401: errorResponses.unauthorized,
      403: learningPathForbiddenResponses.analytics,
      404: learningPathNotFoundResponse,
      429: {
        description:
          'The 20-snapshots-per-minute budget for all credentials, or the per-key or per-organization MCP rate limit, was hit'
      },
      503: ANALYTICS_RATE_LIMIT_UNAVAILABLE_RESPONSE
    }
  }),
  analyticsSnapshotRateLimit,
  validator('param', ZPublicApiLearningPathParam),
  async (c) => {
    try {
      const orgId = c.get('orgId')!;
      const actorId = c.get('actorId');
      const params = c.req.valid('param');
      const analytics = await getPublicApiLearningPathAnalyticsService(orgId, actorId, params);

      c.header('Cache-Control', ANALYTICS_CACHE_CONTROL);
      return c.json({ success: true, data: analytics }, 200);
    } catch (error) {
      return handlePublicApiError(c, error, 'Failed to load learning path analytics');
    }
  }
);

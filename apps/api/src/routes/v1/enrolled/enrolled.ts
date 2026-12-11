import { ZPublicApiEnrolledQuery } from '@cio/utils/validation/public-api';
import { listEnrolledService } from '@api/services/v1/enrolled';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';

import { EnrolledListResponseSchema } from './docs';

export const v1EnrolledRouter = new Hono().get(
  '/',
  describeRoute({
    description:
      "List the key creator's own unfinished courses and published learning paths, most recently active first unless `sort` says otherwise. Requires the `course:read` scope.",
    tags: ['Enrolled'],
    responses: {
      200: {
        description: 'Enrolled items returned successfully',
        content: {
          'application/json': {
            schema: EnrolledListResponseSchema
          }
        }
      },
      400: { description: 'Invalid request query' },
      401: { description: 'Unauthorized' },
      403: { description: 'Forbidden' }
    }
  }),
  validator('query', ZPublicApiEnrolledQuery),
  async (c) => {
    try {
      const orgId = c.get('orgId')!;
      const actorId = c.get('actorId');
      const query = c.req.valid('query');
      const result = await listEnrolledService(orgId, actorId, query);

      return c.json(
        {
          success: true,
          data: result.data,
          pagination: result.pagination,
          counts: result.counts
        },
        200
      );
    } catch (error) {
      return handlePublicApiError(c, error, 'Failed to list enrolled items');
    }
  }
);

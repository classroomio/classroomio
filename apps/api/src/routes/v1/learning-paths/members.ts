import {
  ZPublicApiLearningPathMemberParam,
  ZPublicApiLearningPathParam,
  ZPublicApiPathMembersQuery
} from '@cio/utils/validation/public-api';
import {
  exportPublicApiLearningPathReportService,
  getPublicApiLearningPathAnalyticsService,
  getPublicApiLearningPathMemberService,
  getPublicApiLearningPathReportService,
  listPublicApiLearningPathMembersService
} from '@api/services/v1/learning-paths';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';

import {
  PathAnalyticsResponseSchema,
  PathMemberDetailResponseSchema,
  PathMembersResponseSchema,
  PathReportResponseSchema
} from './docs';

export const v1LearningPathMembersRouter = new Hono()
  .get(
    '/:pathId/members',
    describeRoute({
      description:
        'List members of a learning path, paged, with how each was enrolled and their next due date. Filter by search, role, enrolment source, group or overdue',
      tags: ['Learning Paths'],
      responses: {
        200: {
          description: 'Path members returned successfully',
          content: {
            'application/json': {
              schema: PathMembersResponseSchema
            }
          }
        },
        401: { description: 'Unauthorized' },
        403: { description: 'Forbidden' },
        404: { description: 'Learning path not found' }
      }
    }),
    validator('param', ZPublicApiLearningPathParam),
    validator('query', ZPublicApiPathMembersQuery),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const query = c.req.valid('query');
        const members = await listPublicApiLearningPathMembersService(orgId, actorId, params, query);

        return c.json(
          {
            success: true,
            data: members.data,
            pagination: members.pagination
          },
          200
        );
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list learning path members');
      }
    }
  )
  .get(
    '/:pathId/members/:profileId',
    describeRoute({
      description: 'Get one member of a learning path with per-course progress, due dates and unlock dates',
      tags: ['Learning Paths'],
      responses: {
        200: {
          description: 'Path member returned successfully',
          content: { 'application/json': { schema: PathMemberDetailResponseSchema } }
        },
        401: { description: 'Unauthorized' },
        403: { description: 'Forbidden' },
        404: { description: 'Learning path or member not found' }
      }
    }),
    validator('param', ZPublicApiLearningPathMemberParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const detail = await getPublicApiLearningPathMemberService(orgId, actorId, params);

        return c.json({ success: true, data: detail }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to get learning path member');
      }
    }
  )
  .get(
    '/:pathId/analytics',
    describeRoute({
      description:
        'Learning path analytics: summary, per-course funnel with overdue and blocked counts, stuck items and students',
      tags: ['Learning Paths'],
      responses: {
        200: {
          description: 'Path analytics returned successfully',
          content: { 'application/json': { schema: PathAnalyticsResponseSchema } }
        },
        401: { description: 'Unauthorized' },
        403: { description: 'Forbidden' },
        404: { description: 'Learning path not found' }
      }
    }),
    validator('param', ZPublicApiLearningPathParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const analytics = await getPublicApiLearningPathAnalyticsService(orgId, actorId, params);

        return c.json({ success: true, data: analytics }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to get learning path analytics');
      }
    }
  )
  .get(
    '/:pathId/report',
    describeRoute({
      description:
        'The learning path report: one row per student and course with status, completion, due date, overdue, blocked and how the student was enrolled',
      tags: ['Learning Paths'],
      responses: {
        200: {
          description: 'Path report returned successfully',
          content: { 'application/json': { schema: PathReportResponseSchema } }
        },
        401: { description: 'Unauthorized' },
        403: { description: 'Forbidden' },
        404: { description: 'Learning path not found' }
      }
    }),
    validator('param', ZPublicApiLearningPathParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const report = await getPublicApiLearningPathReportService(orgId, actorId, params);

        return c.json({ success: true, data: report }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to build the learning path report');
      }
    }
  )
  .get(
    '/:pathId/report/export',
    describeRoute({
      description: 'Download the learning path report as CSV, the same table as the dashboard export',
      tags: ['Learning Paths'],
      responses: {
        200: {
          description: 'CSV file',
          content: { 'text/csv': { schema: { type: 'string' } } }
        },
        401: { description: 'Unauthorized' },
        403: { description: 'Forbidden' },
        404: { description: 'Learning path not found' }
      }
    }),
    validator('param', ZPublicApiLearningPathParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const file = await exportPublicApiLearningPathReportService(orgId, actorId, params);

        return c.body(file.csv, 200, {
          'Content-Type': `${file.mimeType}; charset=utf-8`,
          'Content-Disposition': `attachment; filename="${file.fileName}"`
        });
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to export the learning path report');
      }
    }
  );

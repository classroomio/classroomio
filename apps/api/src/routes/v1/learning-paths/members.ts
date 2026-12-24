import {
  ZPublicApiAddLearningPathMembers,
  ZPublicApiLearningPathBulkEnrollmentParam,
  ZPublicApiLearningPathBulkEnrollmentQuery,
  ZPublicApiLearningPathMemberParam,
  ZPublicApiLearningPathParam,
  ZPublicApiPathMembersQuery,
  ZPublicApiUpdateLearningPathMemberRole
} from '@cio/utils/validation/public-api';
import {
  addPublicApiLearningPathMembersService,
  exportPublicApiLearningPathReportService,
  getPublicApiLearningPathBulkEnrollmentService,
  getPublicApiLearningPathMemberService,
  getPublicApiLearningPathReportService,
  listPublicApiLearningPathMembersService,
  removePublicApiLearningPathMemberService,
  updatePublicApiLearningPathMemberRoleService
} from '@api/services/v1/learning-paths';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { errorResponses } from '@api/utils/openapi/responses';
import { describeRoute, validator } from 'hono-openapi';

import {
  AddPathMembersResponseSchema,
  LEARNING_PATH_MEMBERS_TAG,
  PATH_TEAM_RULE,
  PathBulkEnrollmentStatusResponseSchema,
  PathMemberDetailResponseSchema,
  PathMemberResponseSchema,
  PathMembersResponseSchema,
  PathReportResponseSchema,
  learningPathForbiddenResponses,
  learningPathNotFoundResponse,
  pathMemberNotFoundResponse
} from './docs';

export const v1LearningPathMembersRouter = new Hono()
  .get(
    '/:pathId/members',
    describeRoute({
      description: `List the active members of a learning path with their progress, paged and filterable; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_MEMBERS_TAG],
      responses: {
        200: {
          description: 'Path members returned successfully',
          content: {
            'application/json': {
              schema: PathMembersResponseSchema
            }
          }
        },
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.teamRead,
        404: learningPathNotFoundResponse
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
            pagination: members.pagination,
            enrolledTotal: members.enrolledTotal
          },
          200
        );
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list learning path members');
      }
    }
  )
  .post(
    '/:pathId/members',
    describeRoute({
      description: `Add students by profile id or email, and tutors by profile id, to a learning path, granting students its courses; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_MEMBERS_TAG],
      responses: {
        201: {
          description: 'Members added in the request; emails without an account were invited to join',
          content: {
            'application/json': {
              schema: AddPathMembersResponseSchema
            }
          }
        },
        202: {
          description: 'More than 50 members: the add was queued; poll the bulk enrollment status with data.jobId',
          content: {
            'application/json': {
              schema: AddPathMembersResponseSchema
            }
          }
        },
        400: {
          description:
            'Invalid body, or a tutor given by email instead of profileId (in an add of more than 50 it lands in failed instead)'
        },
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.addMembers,
        404: learningPathNotFoundResponse,
        503: { description: 'The bulk add could not be queued in time; retry later' }
      }
    }),
    validator('param', ZPublicApiLearningPathParam),
    validator('json', ZPublicApiAddLearningPathMembers),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const payload = c.req.valid('json');
        const result = await addPublicApiLearningPathMembersService(orgId, actorId, params, payload);

        if (result.mode === 'queued') {
          return c.json({ success: true, data: result }, 202);
        }

        return c.json({ success: true, data: result }, 201);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to add learning path members');
      }
    }
  )
  .get(
    '/:pathId/bulk-enrollment/:jobId',
    describeRoute({
      description: `Get the status of a queued learning path member add, with its summary once it completes; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_MEMBERS_TAG],
      responses: {
        200: {
          description: 'Job status returned; wait data.nextPollMs before polling again',
          content: {
            'application/json': {
              schema: PathBulkEnrollmentStatusResponseSchema
            }
          }
        },
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.teamRead,
        404: { description: 'Learning path not found, or the job is not a member add for this path' }
      }
    }),
    validator('param', ZPublicApiLearningPathBulkEnrollmentParam),
    validator('query', ZPublicApiLearningPathBulkEnrollmentQuery),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const query = c.req.valid('query');
        const status = await getPublicApiLearningPathBulkEnrollmentService(orgId, actorId, params, query);

        return c.json({ success: true, data: status }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to read learning path bulk enrollment status');
      }
    }
  )
  .get(
    '/:pathId/members/:memberId',
    describeRoute({
      description: `Get a learning path member with their progress in each published course of the path; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_MEMBERS_TAG],
      responses: {
        200: {
          description: 'Member returned successfully',
          content: {
            'application/json': {
              schema: PathMemberDetailResponseSchema
            }
          }
        },
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.teamRead,
        404: pathMemberNotFoundResponse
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
  .patch(
    '/:pathId/members/:memberId',
    describeRoute({
      description: `Switch a learning path member between student and tutor; students turned tutors lose the access the path gave them; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_MEMBERS_TAG],
      responses: {
        200: {
          description: 'Member role updated; sending the current role changes nothing',
          content: {
            'application/json': {
              schema: PathMemberResponseSchema
            }
          }
        },
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.memberRole,
        404: pathMemberNotFoundResponse,
        409: { description: "The member's role changed during the request; read it again and retry" }
      }
    }),
    validator('param', ZPublicApiLearningPathMemberParam),
    validator('json', ZPublicApiUpdateLearningPathMemberRole),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const payload = c.req.valid('json');
        const member = await updatePublicApiLearningPathMemberRoleService(orgId, actorId, params, payload);

        return c.json({ success: true, data: member }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to update learning path member role');
      }
    }
  )
  .delete(
    '/:pathId/members/:memberId',
    describeRoute({
      description: `Remove a member from a learning path, revoking course access only the path gave; direct enrollments stay; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_MEMBERS_TAG],
      responses: {
        200: {
          description: 'Member removed; progress and issued certificates are kept',
          content: {
            'application/json': {
              schema: PathMemberResponseSchema
            }
          }
        },
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.memberRole,
        404: pathMemberNotFoundResponse
      }
    }),
    validator('param', ZPublicApiLearningPathMemberParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const member = await removePublicApiLearningPathMemberService(orgId, actorId, params);

        return c.json({ success: true, data: member }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to remove learning path member');
      }
    }
  )
  .get(
    '/:pathId/report',
    describeRoute({
      description: `One row per student and visible course: status, completion and due dates, overdue, blocked and enrollment source; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_MEMBERS_TAG],
      responses: {
        200: {
          description: 'Path report returned successfully',
          content: { 'application/json': { schema: PathReportResponseSchema } }
        },
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.teamRead,
        404: learningPathNotFoundResponse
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
      description: `Download the learning path report as CSV, the same table as the dashboard export; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_MEMBERS_TAG],
      responses: {
        200: {
          description: 'CSV file',
          content: { 'text/csv': { schema: { type: 'string' } } }
        },
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.teamRead,
        404: learningPathNotFoundResponse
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

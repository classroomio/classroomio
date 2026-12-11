import {
  ZPublicApiCreateLearningPath,
  ZPublicApiLearningPathParam,
  ZPublicApiLearningPathsQuery,
  ZPublicApiUpdateLearningPath
} from '@cio/utils/validation/public-api';
import {
  createPublicApiLearningPathService,
  deletePublicApiLearningPathService,
  getLearningPathService,
  listLearningPathsService,
  updatePublicApiLearningPathService
} from '@api/services/v1/learning-paths';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { getEventSource } from '@api/utils/event-source';
import { organizationApiKeyHasScopes } from '@api/services/organization/automation-key';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses } from '@api/utils/openapi/responses';

import {
  LEARNING_PATHS_TAG,
  LearningPathDetailResponseSchema,
  LearningPathResponseSchema,
  LearningPathsListResponseSchema,
  PATH_ADMIN_RULE,
  PATH_LIST_RULE,
  PATH_MEMBER_RULE,
  PATH_TEAM_RULE,
  learningPathForbiddenResponses,
  learningPathNotFoundResponse
} from './docs';

/** Publishing a path also publishes its courses only for a key that could publish them through `/courses/:courseId/publish`. */
function canPublishCourses(keyScopes: string[]): boolean {
  return (
    organizationApiKeyHasScopes(keyScopes, ['public_api:*']) || organizationApiKeyHasScopes(keyScopes, ['course:write'])
  );
}

export const v1LearningPathRouter = new Hono()
  .get(
    '/',
    describeRoute({
      description: `List the organization's learning paths, paged and filterable; ${PATH_LIST_RULE}.`,
      tags: [LEARNING_PATHS_TAG],
      responses: {
        200: {
          description: 'Learning paths returned successfully',
          content: {
            'application/json': {
              schema: LearningPathsListResponseSchema
            }
          }
        },
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.list
      }
    }),
    validator('query', ZPublicApiLearningPathsQuery),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const query = c.req.valid('query');
        const paths = await listLearningPathsService(orgId, actorId, query);

        return c.json(
          {
            success: true,
            data: paths.data,
            pagination: paths.pagination
          },
          200
        );
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list learning paths');
      }
    }
  )
  .post(
    '/',
    describeRoute({
      description: `Create an unpublished learning path, with the key creator as its first tutor; ${PATH_ADMIN_RULE}.`,
      tags: [LEARNING_PATHS_TAG],
      responses: {
        201: {
          description: 'Learning path created successfully',
          content: {
            'application/json': {
              schema: LearningPathResponseSchema
            }
          }
        },
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.create
      }
    }),
    validator('json', ZPublicApiCreateLearningPath),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const payload = c.req.valid('json');
        const path = await createPublicApiLearningPathService(orgId, actorId, payload);

        return c.json(
          {
            success: true,
            data: path
          },
          201
        );
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to create learning path');
      }
    }
  )
  .get(
    '/:pathId',
    describeRoute({
      description: `Get a learning path with its courses in order and its student and certificate counts. Org admins and the path's tutors see every course, published or not; a student member sees only the published ones, which are the courses that count toward their path; ${PATH_MEMBER_RULE}.`,
      tags: [LEARNING_PATHS_TAG],
      responses: {
        200: {
          description: 'Learning path returned successfully',
          content: {
            'application/json': {
              schema: LearningPathDetailResponseSchema
            }
          }
        },
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.read,
        404: learningPathNotFoundResponse
      }
    }),
    validator('param', ZPublicApiLearningPathParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const path = await getLearningPathService(orgId, actorId, params);

        return c.json(
          {
            success: true,
            data: path
          },
          200
        );
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to fetch learning path');
      }
    }
  )
  .patch(
    '/:pathId',
    describeRoute({
      description: `Update a learning path's details, settings, certificate, landing page, publish state or privacy, keeping omitted fields; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATHS_TAG],
      responses: {
        200: {
          description: 'Learning path updated successfully',
          content: {
            'application/json': {
              schema: LearningPathResponseSchema
            }
          }
        },
        400: {
          description:
            'Invalid body, a disallowed landing page link, or self-enrollment on a path that is private or includes private courses'
        },
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.update,
        404: learningPathNotFoundResponse,
        409: { description: 'Another learning path already uses this slug (LEARNING_PATH_SLUG_TAKEN)' }
      }
    }),
    validator('param', ZPublicApiLearningPathParam),
    validator('json', ZPublicApiUpdateLearningPath),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const payload = c.req.valid('json');
        const keyScopes = c.get('automationKey')?.scopes ?? [];
        const eventSource = getEventSource(c);
        const publishCourses = canPublishCourses(keyScopes);
        const path = await updatePublicApiLearningPathService(orgId, actorId, params, payload, {
          eventSource,
          publishCourses
        });

        return c.json(
          {
            success: true,
            data: path
          },
          200
        );
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to update learning path');
      }
    }
  )
  .delete(
    '/:pathId',
    describeRoute({
      description: `Delete a learning path and revoke the course access it granted, keeping progress and other enrollments; ${PATH_ADMIN_RULE}.`,
      tags: [LEARNING_PATHS_TAG],
      responses: {
        200: {
          description: 'Learning path deleted successfully',
          content: {
            'application/json': {
              schema: LearningPathResponseSchema
            }
          }
        },
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.adminWrite,
        404: learningPathNotFoundResponse
      }
    }),
    validator('param', ZPublicApiLearningPathParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const path = await deletePublicApiLearningPathService(orgId, actorId, params);

        return c.json(
          {
            success: true,
            data: path
          },
          200
        );
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to delete learning path');
      }
    }
  );

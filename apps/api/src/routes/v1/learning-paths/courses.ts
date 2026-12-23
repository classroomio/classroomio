import {
  ZPublicApiAddLearningPathCourses,
  ZPublicApiAvailablePathCoursesQuery,
  ZPublicApiLearningPathCourseParam,
  ZPublicApiLearningPathParam,
  ZPublicApiUpdateLearningPathCourse,
  ZPublicApiReorderPathCourses
} from '@cio/utils/validation/public-api';
import {
  addCoursesToPublicApiLearningPathService,
  listPublicApiAvailablePathCoursesService,
  removeCourseFromPublicApiPathService,
  updatePublicApiPathCourseService,
  listPublicApiPathCourseExercisesService,
  reorderPublicApiPathCoursesService
} from '@api/services/v1/learning-paths';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { errorResponses } from '@api/utils/openapi/responses';
import {
  AvailablePathCoursesResponseSchema,
  LEARNING_PATH_COURSES_TAG,
  PATH_TEAM_RULE,
  PathCourseResponseSchema,
  PathCourseExercisesResponseSchema,
  PathCourseSettingsResponseSchema,
  PathCoursesResponseSchema,
  ReorderPathCoursesResponseSchema,
  learningPathForbiddenResponses,
  learningPathNotFoundResponse
} from './docs';
import { describeRoute, validator } from 'hono-openapi';

export const v1LearningPathCoursesRouter = new Hono()
  .get(
    '/:pathId/available-courses',
    describeRoute({
      description: `List the organization's active courses not yet in a learning path, by title; PUBLIC-type ones are listed but cannot be added; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_COURSES_TAG],
      responses: {
        200: {
          description: 'Courses returned; a path tutor who is not an org admin only sees courses they are a member of',
          content: {
            'application/json': {
              schema: AvailablePathCoursesResponseSchema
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
    validator('query', ZPublicApiAvailablePathCoursesQuery),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const query = c.req.valid('query');
        const result = await listPublicApiAvailablePathCoursesService(orgId, actorId, params, query);

        return c.json({ success: true, data: result.items, pagination: result.pagination }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list available learning path courses');
      }
    }
  )
  .get(
    '/:pathId/courses/:courseId/exercises',
    describeRoute({
      description: `List a learning path course's exercises for picking the required exercise; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_COURSES_TAG],
      responses: {
        200: {
          description: 'Exercises of the course, by title',
          content: {
            'application/json': {
              schema: PathCourseExercisesResponseSchema
            }
          }
        },
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.teamRead,
        404: learningPathNotFoundResponse
      }
    }),
    validator('param', ZPublicApiLearningPathCourseParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const exercises = await listPublicApiPathCourseExercisesService(orgId, actorId, params);

        return c.json({ success: true, data: exercises }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list learning path course exercises');
      }
    }
  )
  .put(
    '/:pathId/courses/order',
    describeRoute({
      description: `Reorder a learning path's courses by sending every course id in the new order; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_COURSES_TAG],
      responses: {
        200: {
          description: 'Path courses reordered successfully',
          content: {
            'application/json': {
              schema: ReorderPathCoursesResponseSchema
            }
          }
        },
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.teamWrite,
        404: learningPathNotFoundResponse
      }
    }),
    validator('param', ZPublicApiLearningPathParam),
    validator('json', ZPublicApiReorderPathCourses),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const payload = c.req.valid('json');
        const result = await reorderPublicApiPathCoursesService(orgId, actorId, params, payload);

        return c.json(
          {
            success: true,
            data: result
          },
          200
        );
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to reorder learning path courses');
      }
    }
  )
  .delete(
    '/:pathId/courses/:courseId',
    describeRoute({
      description: `Remove a course from a learning path; members keep their access and progress in it; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_COURSES_TAG],
      responses: {
        200: {
          description: 'Course removed successfully',
          content: {
            'application/json': {
              schema: PathCourseResponseSchema
            }
          }
        },
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.teamWrite,
        404: { description: 'Learning path not found, or the course is not in the path' }
      }
    }),
    validator('param', ZPublicApiLearningPathCourseParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const result = await removeCourseFromPublicApiPathService(orgId, actorId, params);

        return c.json(
          {
            success: true,
            data: result
          },
          200
        );
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to remove course from learning path');
      }
    }
  )
  .post(
    '/:pathId/courses',
    describeRoute({
      description: `Add courses to the end of a learning path and grant them to its students; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_COURSES_TAG],
      responses: {
        200: {
          description: 'Courses added successfully',
          content: {
            'application/json': {
              schema: PathCoursesResponseSchema
            }
          }
        },
        400: { description: 'Invalid body, or a course has the PUBLIC type, which paths cannot include' },
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.teamWrite,
        404: { description: 'Learning path not found, or a course is not in this organization' }
      }
    }),
    validator('param', ZPublicApiLearningPathParam),
    validator('json', ZPublicApiAddLearningPathCourses),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const payload = c.req.valid('json');
        const courses = await addCoursesToPublicApiLearningPathService(orgId, actorId, params, payload);

        return c.json(
          {
            success: true,
            data: courses
          },
          200
        );
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to add courses to learning path');
      }
    }
  )
  .patch(
    '/:pathId/courses/:courseId',
    describeRoute({
      description: `Set a course's completion requirement, due date or visibility inside a learning path. Members are re-synced in the background; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_COURSES_TAG],
      responses: {
        200: {
          description: 'Course settings updated',
          content: { 'application/json': { schema: PathCourseSettingsResponseSchema } }
        },
        400: { description: 'Invalid request body, or the required exercise is not in this course' },
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.teamWrite,
        404: { description: 'Learning path not found, or the course is not in this path' }
      }
    }),
    validator('param', ZPublicApiLearningPathCourseParam),
    validator('json', ZPublicApiUpdateLearningPathCourse),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const payload = c.req.valid('json');
        const course = await updatePublicApiPathCourseService(orgId, actorId, params, payload);

        return c.json({ success: true, data: course }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to update learning path course');
      }
    }
  );

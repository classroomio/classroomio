import {
  ZPublicApiAttachCourseActivityPackage,
  ZPublicApiCourseActivityDetailResponse,
  ZPublicApiCourseActivityIdResponse,
  ZPublicApiCourseActivityLearnerDetailResponse,
  ZPublicApiCourseActivityLearnerParam,
  ZPublicApiCourseActivityLearnerResponse,
  ZPublicApiCourseActivityPackageAttachResponse,
  ZPublicApiCourseActivityParam,
  ZPublicApiCourseActivityResetResponse,
  ZPublicApiCourseActivityResponse,
  ZPublicApiCourseActivityResultsExportQuery,
  ZPublicApiCourseActivityResultsExportResponse,
  ZPublicApiCourseActivityResultsExtra,
  ZPublicApiCourseActivityResultsQuery,
  ZPublicApiCourseConvertResponse,
  ZPublicApiCourseParam,
  ZPublicApiCreateCourseActivity,
  ZPublicApiUpdateCourseActivity,
  ZPublicApiUpdateCourseActivitySettings
} from '@cio/utils/validation/public-api';
import {
  attachPublicApiCourseActivityPackageService,
  convertPublicApiCourseToStandardService,
  createPublicApiCourseActivityService,
  deletePublicApiCourseActivityService,
  detachPublicApiCourseActivityPackageService,
  exportPublicApiCourseActivityResultsService,
  getPublicApiCourseActivityLearnerResultService,
  getPublicApiCourseActivityService,
  listPublicApiCourseActivityResultsService,
  resetPublicApiCourseActivityLearnerService,
  updatePublicApiCourseActivityService,
  updatePublicApiCourseActivitySettingsService
} from '@api/services/v1/courses/activities';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, itemResponse, jsonResponse, paginatedResponse } from '@api/utils/openapi/responses';
import { COURSE_TEAM_RULE, activityForbiddenResponses, mcpRateLimitResponse } from './docs';

const TAG = 'Course Activities';
const ACTIVITY_NOT_FOUND = { description: 'Course or activity not found' };
const ActivityIdResponse = itemResponse(ZPublicApiCourseActivityIdResponse);

export const v1CourseActivitiesRouter = new Hono()
  .post(
    '/',
    describeRoute({
      description: `Add a SCORM activity to a course, then attach a package to it; ${COURSE_TEAM_RULE}, and the plan must include SCORM.`,
      tags: [TAG],
      responses: {
        201: jsonResponse('Activity created', itemResponse(ZPublicApiCourseActivityResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: activityForbiddenResponses.writeWithPlan,
        404: { description: 'Course or section not found' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseParam),
    validator('json', ZPublicApiCreateCourseActivity),
    async (c) => {
      try {
        const activity = await createPublicApiCourseActivityService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: activity }, 201);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to create course activity');
      }
    }
  )
  .get(
    '/:activityId',
    describeRoute({
      description: `Get an activity with its settings, attached package, versions and modules; ${COURSE_TEAM_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse('Activity returned', itemResponse(ZPublicApiCourseActivityDetailResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: activityForbiddenResponses.read,
        404: ACTIVITY_NOT_FOUND,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseActivityParam),
    async (c) => {
      try {
        const result = await getPublicApiCourseActivityService(c.get('orgId')!, c.get('actorId'), c.req.valid('param'));

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to fetch course activity');
      }
    }
  )
  .put(
    '/:activityId',
    describeRoute({
      description: `Update an activity's title, instructions or release; send only the fields to change; ${COURSE_TEAM_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse('Activity updated', itemResponse(ZPublicApiCourseActivityResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: activityForbiddenResponses.writeWithPlan,
        404: ACTIVITY_NOT_FOUND,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseActivityParam),
    validator('json', ZPublicApiUpdateCourseActivity),
    async (c) => {
      try {
        const activity = await updatePublicApiCourseActivityService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: activity }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to update course activity');
      }
    }
  )
  .put(
    '/:activityId/settings',
    describeRoute({
      description: `Replace an activity's completion rule, module order and retake settings; a field left out returns to its default; ${COURSE_TEAM_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse('Settings saved', ActivityIdResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: activityForbiddenResponses.writeWithPlan,
        404: ACTIVITY_NOT_FOUND,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseActivityParam),
    validator('json', ZPublicApiUpdateCourseActivitySettings),
    async (c) => {
      try {
        const result = await updatePublicApiCourseActivitySettingsService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to update course activity settings');
      }
    }
  )
  .put(
    '/:activityId/package',
    describeRoute({
      description: `Attach a library package to an activity, replacing any attached one; learners on the old package restart; ${COURSE_TEAM_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse('Package attached', itemResponse(ZPublicApiCourseActivityPackageAttachResponse)),
        400: { description: 'The package has no ready version yet' },
        401: errorResponses.unauthorized,
        403: activityForbiddenResponses.writeWithPlan,
        404: { description: 'Course, activity or package not found' },
        409: { description: 'The package is identical to the attached one' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseActivityParam),
    validator('json', ZPublicApiAttachCourseActivityPackage),
    async (c) => {
      try {
        const result = await attachPublicApiCourseActivityPackageService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to attach course activity package');
      }
    }
  )
  .delete(
    '/:activityId/package',
    describeRoute({
      description: `Detach the package from an activity; the package stays in the library; ${COURSE_TEAM_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse('Package detached', ActivityIdResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: activityForbiddenResponses.write,
        404: ACTIVITY_NOT_FOUND,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseActivityParam),
    async (c) => {
      try {
        const result = await detachPublicApiCourseActivityPackageService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param')
        );

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to detach course activity package');
      }
    }
  )
  .delete(
    '/:activityId',
    describeRoute({
      description: `Permanently delete an activity with its learners' attempts and completions; ${COURSE_TEAM_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse('Activity deleted', ActivityIdResponse),
        400: { description: 'The activity is the package of a single-activity course, which cannot be deleted' },
        401: errorResponses.unauthorized,
        403: activityForbiddenResponses.write,
        404: ACTIVITY_NOT_FOUND,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseActivityParam),
    async (c) => {
      try {
        const result = await deletePublicApiCourseActivityService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param')
        );

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to delete course activity');
      }
    }
  )
  .get(
    '/:activityId/results',
    describeRoute({
      description: `List each student's SCORM status, score, time and attempts with a summary; ${COURSE_TEAM_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse(
          'Results returned; summary counts every student, not just this page',
          paginatedResponse(ZPublicApiCourseActivityLearnerResponse, ZPublicApiCourseActivityResultsExtra)
        ),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: activityForbiddenResponses.resultsRead,
        404: ACTIVITY_NOT_FOUND,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseActivityParam),
    validator('query', ZPublicApiCourseActivityResultsQuery),
    async (c) => {
      try {
        const result = await listPublicApiCourseActivityResultsService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('query')
        );

        return c.json(
          { success: true, data: result.items, summary: result.summary, pagination: result.pagination },
          200
        );
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list course activity results');
      }
    }
  )
  .get(
    '/:activityId/results/export',
    describeRoute({
      description: `Export every student's SCORM results as CSV text; ${COURSE_TEAM_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse('CSV returned', itemResponse(ZPublicApiCourseActivityResultsExportResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: activityForbiddenResponses.resultsRead,
        404: ACTIVITY_NOT_FOUND,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseActivityParam),
    validator('query', ZPublicApiCourseActivityResultsExportQuery),
    async (c) => {
      try {
        const result = await exportPublicApiCourseActivityResultsService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('query')
        );

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to export course activity results');
      }
    }
  )
  .get(
    '/:activityId/results/:profileId',
    describeRoute({
      description: `Get every attempt of one student with its modules, interactions and events; ${COURSE_TEAM_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse('Attempts returned', itemResponse(ZPublicApiCourseActivityLearnerDetailResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: activityForbiddenResponses.resultsRead,
        404: { description: 'Course, activity or student not found' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseActivityLearnerParam),
    async (c) => {
      try {
        const result = await getPublicApiCourseActivityLearnerResultService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param')
        );

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to fetch course activity learner results');
      }
    }
  )
  .post(
    '/:activityId/results/:profileId/reset',
    describeRoute({
      description: `Delete one student's attempts and completion on an activity so they can start over; ${COURSE_TEAM_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse('Progress reset', itemResponse(ZPublicApiCourseActivityResetResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: activityForbiddenResponses.resultsWrite,
        404: { description: 'Course, activity or student not found' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseActivityLearnerParam),
    async (c) => {
      try {
        const result = await resetPublicApiCourseActivityLearnerService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param')
        );

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to reset course activity learner');
      }
    }
  );

export const v1CourseConvertRouter = new Hono().post(
  '/',
  describeRoute({
    description: `Convert a single-activity course into a standard course so it can hold lessons and exercises; ${COURSE_TEAM_RULE}.`,
    tags: ['Courses'],
    responses: {
      200: jsonResponse('Course converted', itemResponse(ZPublicApiCourseConvertResponse)),
      400: errorResponses.badRequest,
      401: errorResponses.unauthorized,
      403: activityForbiddenResponses.write,
      404: { description: 'Course not found' },
      429: mcpRateLimitResponse
    }
  }),
  validator('param', ZPublicApiCourseParam),
  async (c) => {
    try {
      const result = await convertPublicApiCourseToStandardService(
        c.get('orgId')!,
        c.get('actorId'),
        c.req.valid('param')
      );

      return c.json({ success: true, data: result }, 200);
    } catch (error) {
      return handlePublicApiError(c, error, 'Failed to convert course to standard');
    }
  }
);

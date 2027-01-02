import {
  ZPublicApiCiteKbPage,
  ZPublicApiCourseLessonParam,
  ZPublicApiLessonKbCitationParam,
  ZPublicApiUpdateKbPageCitation
} from '@cio/utils/validation/public-api';
import {
  citePublicApiKbPageInLessonService,
  listPublicApiLessonKbCitationsService,
  markPublicApiLessonKbCitationReviewedService,
  removePublicApiLessonKbCitationService,
  updatePublicApiLessonKbCitationService
} from '@api/services/v1/kb';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, jsonResponse } from '@api/utils/openapi/responses';
import { requirePublicApiScopes } from '@api/middlewares/public-api-scopes';
import { KB_CITATIONS_TAG, LessonKbCitationsResponse } from '../kb/docs';
import { COURSE_TEAM_RULE, mcpRateLimitResponse } from './docs';

const forbidden = (scope: string) => ({
  description: `Missing ${scope} or kb:read, or the key creator is not a course tutor/admin or an org admin`
});
const lessonNotFound = { description: 'Course or lesson not found' };
const citationNotFound = { description: 'Course, lesson or citation not found' };

/** Knowledge Base pages a lesson was written from. Needs the course scope of the path and kb:read. */
export const v1CourseLessonKbCitationsRouter = new Hono()
  .use('*', requirePublicApiScopes(['kb:read']))
  .get(
    '/',
    describeRoute({
      description: `List the Knowledge Base pages a lesson cites, each marked when the page changed since; ${COURSE_TEAM_RULE}.`,
      tags: [KB_CITATIONS_TAG],
      responses: {
        200: jsonResponse('Cited pages the key creator can read, and a count of the rest', LessonKbCitationsResponse),
        401: errorResponses.unauthorized,
        403: forbidden('course:read'),
        404: lessonNotFound,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseLessonParam),
    async (c) => {
      try {
        const citations = await listPublicApiLessonKbCitationsService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param')
        );

        return c.json({ success: true, data: citations }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list cited pages');
      }
    }
  )
  .post(
    '/',
    describeRoute({
      description: `Cite a Knowledge Base page the key creator can read in a lesson, optionally as required reading anchored to a lesson heading; ${COURSE_TEAM_RULE}.`,
      tags: [KB_CITATIONS_TAG],
      responses: {
        201: jsonResponse('The lesson citations after the change', LessonKbCitationsResponse),
        400: { description: 'Invalid body, or the page is a lesson note or template' },
        401: errorResponses.unauthorized,
        403: forbidden('course:write'),
        404: { description: 'Course, lesson or page not found, or the key creator cannot read the page' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseLessonParam),
    validator('json', ZPublicApiCiteKbPage),
    async (c) => {
      try {
        const citations = await citePublicApiKbPageInLessonService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: citations }, 201);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to cite page');
      }
    }
  )
  .patch(
    '/:citationId',
    describeRoute({
      description: `Set whether a cited page is required reading, the lesson heading it supports, its order or its "why read this" note; ${COURSE_TEAM_RULE}.`,
      tags: [KB_CITATIONS_TAG],
      responses: {
        200: jsonResponse('The lesson citations after the change', LessonKbCitationsResponse),
        400: { description: 'Invalid body, or no field to change' },
        401: errorResponses.unauthorized,
        403: forbidden('course:write'),
        404: citationNotFound,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiLessonKbCitationParam),
    validator('json', ZPublicApiUpdateKbPageCitation),
    async (c) => {
      try {
        const citations = await updatePublicApiLessonKbCitationService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: citations }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to update citation');
      }
    }
  )
  .post(
    '/:citationId/reviewed',
    describeRoute({
      description: `Mark a lesson as checked against its changed page, so it is no longer outdated; ${COURSE_TEAM_RULE}.`,
      tags: [KB_CITATIONS_TAG],
      responses: {
        200: jsonResponse('The lesson citations after the change', LessonKbCitationsResponse),
        401: errorResponses.unauthorized,
        403: forbidden('course:write'),
        404: citationNotFound,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiLessonKbCitationParam),
    async (c) => {
      try {
        const citations = await markPublicApiLessonKbCitationReviewedService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param')
        );

        return c.json({ success: true, data: citations }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to mark the lesson as reviewed');
      }
    }
  )
  .delete(
    '/:citationId',
    describeRoute({
      description: `Stop citing a page in a lesson; the lesson content is unchanged; ${COURSE_TEAM_RULE}.`,
      tags: [KB_CITATIONS_TAG],
      responses: {
        200: jsonResponse('The lesson citations after the change', LessonKbCitationsResponse),
        401: errorResponses.unauthorized,
        403: forbidden('course:write'),
        404: citationNotFound,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiLessonKbCitationParam),
    async (c) => {
      try {
        const citations = await removePublicApiLessonKbCitationService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param')
        );

        return c.json({ success: true, data: citations }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to remove citation');
      }
    }
  );

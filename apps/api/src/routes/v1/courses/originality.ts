import {
  ZPublicApiCourseExerciseParam,
  ZPublicApiCourseSubmissionParam,
  ZPublicApiExerciseOriginalityClustersResponse,
  ZPublicApiExerciseOriginalityRecheckResponse,
  ZPublicApiExerciseOriginalityResponse,
  ZPublicApiExerciseOriginalitySettingsResponse,
  ZPublicApiOriginalityRecheckResponse,
  ZPublicApiOriginalityReviewResponse,
  ZPublicApiReviewSubmissionOriginality,
  ZPublicApiSubmissionOriginalityResponse,
  ZPublicApiSubmissionOriginalitySourceParam,
  ZPublicApiSubmissionOriginalitySourceResponse,
  ZPublicApiUpdateExerciseOriginalitySettings
} from '@cio/utils/validation/public-api';
import {
  getExerciseOriginalityClustersService,
  getExerciseOriginalityService,
  getExerciseOriginalitySettingsService,
  getSubmissionOriginalityService,
  getSubmissionOriginalitySourceService,
  recheckExerciseOriginalityService,
  recheckSubmissionOriginalityService,
  reviewSubmissionOriginalityService,
  updateExerciseOriginalitySettingsService
} from '@api/services/v1/courses/originality';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, itemResponse, jsonResponse } from '@api/utils/openapi/responses';
import {
  COURSE_GRADER_RULE,
  COURSE_TEAM_RULE,
  mcpRateLimitResponse,
  originalityForbiddenResponses,
  originalityUnavailableResponse
} from './docs';

const TAG = 'Course Originality';
const ExerciseSettingsResponse = itemResponse(ZPublicApiExerciseOriginalitySettingsResponse);

export const v1CourseSubmissionOriginalityRouter = new Hono()
  .get(
    '/',
    describeRoute({
      description: `Get a submission's Originality report: score, flags, checked text and matches; ${COURSE_GRADER_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse(
          'The report; check is null when the submission was never checked. Readable on every plan.',
          itemResponse(ZPublicApiSubmissionOriginalityResponse)
        ),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: originalityForbiddenResponses.read,
        404: { description: 'Course or submission not found' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseSubmissionParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const report = await getSubmissionOriginalityService(orgId, actorId, c.req.valid('param'));

        return c.json({ success: true, data: report }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to fetch originality report');
      }
    }
  )
  .patch(
    '/',
    describeRoute({
      description: `Record your review of a submission's Originality report; it never changes the grade; ${COURSE_GRADER_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse('Review saved', itemResponse(ZPublicApiOriginalityReviewResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: originalityForbiddenResponses.write,
        404: { description: 'Course, submission or check not found (INTEGRITY_CHECK_NOT_FOUND)' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseSubmissionParam),
    validator('json', ZPublicApiReviewSubmissionOriginality),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const review = await reviewSubmissionOriginalityService(
          orgId,
          actorId,
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: review }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to save originality review');
      }
    }
  )
  .post(
    '/checks',
    describeRoute({
      description: `Queue a new Originality check of a submission; the result arrives later; ${COURSE_GRADER_RULE}.`,
      tags: [TAG],
      responses: {
        202: jsonResponse(
          'Check queued; poll the report or listen for course.submission.originality_completed',
          itemResponse(ZPublicApiOriginalityRecheckResponse)
        ),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: originalityForbiddenResponses.write,
        404: { description: 'Course or submission not found' },
        409: {
          description:
            'A check is already running (INTEGRITY_CHECK_IN_PROGRESS), or Originality is off (INTEGRITY_DISABLED)'
        },
        429: mcpRateLimitResponse,
        503: originalityUnavailableResponse
      }
    }),
    validator('param', ZPublicApiCourseSubmissionParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const check = await recheckSubmissionOriginalityService(orgId, actorId, c.req.valid('param'));

        return c.json({ success: true, data: check }, 202);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to queue originality check');
      }
    }
  )
  .get(
    '/sources/:matchId',
    describeRoute({
      description: `Get the text of a matched submission with the matched passages marked; the key creator must be able to grade both courses.`,
      tags: [TAG],
      responses: {
        200: jsonResponse(
          "The matched submission's text and student; spans index into text",
          itemResponse(ZPublicApiSubmissionOriginalitySourceResponse)
        ),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: originalityForbiddenResponses.source,
        404: { description: 'Course, submission, check or match not found, or the matched submission was deleted' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiSubmissionOriginalitySourceParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const source = await getSubmissionOriginalitySourceService(orgId, actorId, c.req.valid('param'));

        return c.json({ success: true, data: source }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to fetch matched source');
      }
    }
  );

export const v1CourseExerciseOriginalityRouter = new Hono()
  .get(
    '/originality',
    describeRoute({
      description: `List an exercise's submissions with their Originality scores and the score distribution; ${COURSE_GRADER_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse(
          'Exercise overview, newest submission first',
          itemResponse(ZPublicApiExerciseOriginalityResponse)
        ),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: originalityForbiddenResponses.read,
        404: { description: 'Course or exercise not found' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseExerciseParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const overview = await getExerciseOriginalityService(orgId, actorId, c.req.valid('param'));

        return c.json({ success: true, data: overview }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to fetch exercise originality');
      }
    }
  )
  .get(
    '/originality/clusters',
    describeRoute({
      description: `Group an exercise's submissions that share passages, with the shared words between each pair; ${COURSE_GRADER_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse(
          'Groups of two or more submissions, computed on request; status says why the list is empty',
          itemResponse(ZPublicApiExerciseOriginalityClustersResponse)
        ),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: originalityForbiddenResponses.read,
        404: { description: 'Course or exercise not found' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseExerciseParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const clusters = await getExerciseOriginalityClustersService(orgId, actorId, c.req.valid('param'));

        return c.json({ success: true, data: clusters }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to fetch exercise originality clusters');
      }
    }
  )
  .post(
    '/originality/checks',
    describeRoute({
      description: `Recheck every submission of an exercise, at most once every five minutes; ${COURSE_GRADER_RULE}.`,
      tags: [TAG],
      responses: {
        202: jsonResponse('Rechecks queued', itemResponse(ZPublicApiExerciseOriginalityRecheckResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: originalityForbiddenResponses.write,
        404: { description: 'Course or exercise not found' },
        409: { description: 'Originality is off for the organization (INTEGRITY_DISABLED)' },
        429: {
          description:
            'Rechecked less than five minutes ago (INTEGRITY_RECHECK_RATE_LIMITED), or the MCP rate limit was hit'
        },
        503: originalityUnavailableResponse
      }
    }),
    validator('param', ZPublicApiCourseExerciseParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const result = await recheckExerciseOriginalityService(orgId, actorId, c.req.valid('param'));

        return c.json({ success: true, data: result }, 202);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to queue exercise recheck');
      }
    }
  )
  .get(
    '/originality-settings',
    describeRoute({
      description: `Get an exercise's Originality settings: its own overrides and what applies; ${COURSE_GRADER_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse('Exercise Originality settings', ExerciseSettingsResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: originalityForbiddenResponses.settingsRead,
        404: { description: 'Course or exercise not found' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseExerciseParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const settings = await getExerciseOriginalitySettingsService(orgId, actorId, c.req.valid('param'));

        return c.json({ success: true, data: settings }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to fetch exercise originality settings');
      }
    }
  )
  .patch(
    '/originality-settings',
    describeRoute({
      description: `Change an exercise's Originality overrides; omitted fields keep their values; ${COURSE_TEAM_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse('Settings saved; they apply to checks that start from now on', ExerciseSettingsResponse),
        400: { description: 'Invalid path or body, or no fields to update' },
        401: errorResponses.unauthorized,
        403: originalityForbiddenResponses.settingsWrite,
        404: { description: 'Course or exercise not found' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiCourseExerciseParam),
    validator('json', ZPublicApiUpdateExerciseOriginalitySettings),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const settings = await updateExerciseOriginalitySettingsService(
          orgId,
          actorId,
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: settings }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to update exercise originality settings');
      }
    }
  );

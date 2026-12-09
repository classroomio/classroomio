import {
  ZPublicApiAddLearningPathEnrollmentRule,
  ZPublicApiLearningPathEnrollmentRuleParam,
  ZPublicApiLearningPathParam,
  ZPublicApiSetLearningPathTags
} from '@cio/utils/validation/public-api';
import {
  addPublicApiLearningPathEnrollmentRuleService,
  listPublicApiLearningPathEnrollmentRulesService,
  removePublicApiLearningPathEnrollmentRuleService,
  setPublicApiLearningPathTagsService
} from '@api/services/v1/learning-paths';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';

import { errorResponses } from '@api/utils/openapi/responses';
import {
  LEARNING_PATHS_TAG,
  LEARNING_PATH_MEMBERS_TAG,
  PATH_TEAM_RULE,
  PathEnrollmentRuleResponseSchema,
  PathEnrollmentRulesResponseSchema,
  PathTagsResponseSchema,
  learningPathForbiddenResponses,
  learningPathNotFoundResponse
} from './docs';

export const v1LearningPathGroupsRouter = new Hono()
  .get(
    '/:pathId/enrollment-rules',
    describeRoute({
      description: `List the groups (cohorts or all learners) enrolled in a learning path; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_MEMBERS_TAG],
      responses: {
        200: {
          description: 'Enrolled groups returned successfully',
          content: { 'application/json': { schema: PathEnrollmentRulesResponseSchema } }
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
        const rules = await listPublicApiLearningPathEnrollmentRulesService(orgId, actorId, params);

        return c.json({ success: true, data: rules }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list learning path groups');
      }
    }
  )
  .post(
    '/:pathId/enrollment-rules',
    describeRoute({
      description: `Enroll a cohort, or all learners (org admins only). Members are enrolled in the background and later joiners are added automatically; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_MEMBERS_TAG],
      responses: {
        201: {
          description: 'Group enrolled',
          content: { 'application/json': { schema: PathEnrollmentRuleResponseSchema } }
        },
        400: { description: 'Invalid request body' },
        401: errorResponses.unauthorized,
        403: {
          description: `${learningPathForbiddenResponses.teamWrite.description}, or all learners is enrolled by someone who is not an org admin`
        },
        404: { description: 'Learning path or cohort not found' },
        409: { description: 'The group is already enrolled' }
      }
    }),
    validator('param', ZPublicApiLearningPathParam),
    validator('json', ZPublicApiAddLearningPathEnrollmentRule),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const payload = c.req.valid('json');
        const rule = await addPublicApiLearningPathEnrollmentRuleService(orgId, actorId, params, payload);

        return c.json({ success: true, data: rule }, 201);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to enrol the group');
      }
    }
  )
  .delete(
    '/:pathId/enrollment-rules/:ruleId',
    describeRoute({
      description:
        'Remove a group from a learning path. In the background, people with no other way into the path leave it; everyone else keeps it',
      tags: [LEARNING_PATH_MEMBERS_TAG],
      responses: {
        200: {
          description: 'Group removed',
          content: { 'application/json': { schema: PathEnrollmentRuleResponseSchema } }
        },
        401: errorResponses.unauthorized,
        403: {
          description: `${learningPathForbiddenResponses.teamWrite.description}, or all learners is removed by someone who is not an org admin`
        },
        404: { description: 'Learning path or group not found' }
      }
    }),
    validator('param', ZPublicApiLearningPathEnrollmentRuleParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const rule = await removePublicApiLearningPathEnrollmentRuleService(orgId, actorId, params);

        return c.json({ success: true, data: rule }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to remove the group');
      }
    }
  )
  .put(
    '/:pathId/tags',
    describeRoute({
      description: `Replace a learning path's topics with the given org tags; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATHS_TAG],
      responses: {
        200: {
          description: 'Tags set',
          content: { 'application/json': { schema: PathTagsResponseSchema } }
        },
        400: { description: 'Invalid request body or a tag from another organization' },
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.teamWrite,
        404: learningPathNotFoundResponse
      }
    }),
    validator('param', ZPublicApiLearningPathParam),
    validator('json', ZPublicApiSetLearningPathTags),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const payload = c.req.valid('json');
        const tags = await setPublicApiLearningPathTagsService(orgId, actorId, params, payload);

        return c.json({ success: true, data: tags }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to set learning path tags');
      }
    }
  );

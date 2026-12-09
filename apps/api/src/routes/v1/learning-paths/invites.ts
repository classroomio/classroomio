import {
  ZPublicApiLearningPathParam,
  ZPublicApiSetLearningPathInviteLinkRevoked
} from '@cio/utils/validation/public-api';
import {
  createPublicApiLearningPathInviteLinkService,
  getPublicApiLearningPathInviteLinkService,
  setPublicApiLearningPathInviteLinkRevokedService
} from '@api/services/v1/learning-paths';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { errorResponses } from '@api/utils/openapi/responses';
import { describeRoute, validator } from 'hono-openapi';

import {
  LEARNING_PATH_INVITES_TAG,
  NullablePathInviteLinkResponseSchema,
  PATH_TEAM_RULE,
  PathInviteLinkResponseSchema,
  learningPathForbiddenResponses,
  learningPathNotFoundResponse
} from './docs';

export const v1LearningPathInvitesRouter = new Hono()
  .get(
    '/:pathId/invite-link',
    describeRoute({
      description: `Get the learning path's shareable student join link; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_INVITES_TAG],
      responses: {
        200: {
          description: 'Invite link returned; data is null if no link has been created yet',
          content: { 'application/json': { schema: NullablePathInviteLinkResponseSchema } }
        },
        400: errorResponses.badRequest,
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
        const result = await getPublicApiLearningPathInviteLinkService(orgId, actorId, params);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to load learning path invite link');
      }
    }
  )
  .post(
    '/:pathId/invite-link',
    describeRoute({
      description: `Get the learning path's shareable student join link, creating it on the first call; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_INVITES_TAG],
      responses: {
        200: {
          description: 'Invite link returned; repeat calls return the same link, and a disabled link is returned as is',
          content: { 'application/json': { schema: PathInviteLinkResponseSchema } }
        },
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.teamWrite,
        404: learningPathNotFoundResponse
      }
    }),
    validator('param', ZPublicApiLearningPathParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const result = await createPublicApiLearningPathInviteLinkService(orgId, actorId, params);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to create learning path invite link');
      }
    }
  )
  .patch(
    '/:pathId/invite-link',
    describeRoute({
      description: `Disable or re-enable the join link. Re-enabling a disabled link issues a new URL; an active link is returned unchanged; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_INVITES_TAG],
      responses: {
        200: {
          description: 'Invite link updated',
          content: { 'application/json': { schema: PathInviteLinkResponseSchema } }
        },
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.teamWrite,
        404: { description: 'Learning path or invite link not found' }
      }
    }),
    validator('param', ZPublicApiLearningPathParam),
    validator('json', ZPublicApiSetLearningPathInviteLinkRevoked),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const payload = c.req.valid('json');
        const result = await setPublicApiLearningPathInviteLinkRevokedService(orgId, actorId, params, payload);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to update learning path invite link');
      }
    }
  );

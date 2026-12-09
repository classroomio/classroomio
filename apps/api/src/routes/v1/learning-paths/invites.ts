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
import { describeRoute, validator } from 'hono-openapi';

import { NullablePathInviteLinkResponseSchema, PathInviteLinkResponseSchema } from './docs';

const PATH_TEAM_RULE = 'the API key creator must be an org admin';

export const v1LearningPathInvitesRouter = new Hono()
  .get(
    '/:pathId/invite-link',
    describeRoute({
      description: `Get the learning path's shareable student join link; ${PATH_TEAM_RULE}`,
      tags: ['Learning Paths'],
      responses: {
        200: {
          description: 'Invite link returned; data is null if no link has been created yet',
          content: { 'application/json': { schema: NullablePathInviteLinkResponseSchema } }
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
      description: `Get the learning path's shareable student join link, creating it on the first call; ${PATH_TEAM_RULE}`,
      tags: ['Learning Paths'],
      responses: {
        200: {
          description: 'Invite link returned; repeat calls return the same link, and a disabled link is returned as is',
          content: { 'application/json': { schema: PathInviteLinkResponseSchema } }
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
      description: `Disable the learning path's student join link, or enable it under a new URL. Enabling a disabled link issues a new token and the old URL stops working; enabling a link that is already active returns it unchanged; ${PATH_TEAM_RULE}`,
      tags: ['Learning Paths'],
      responses: {
        200: {
          description: 'Invite link updated',
          content: { 'application/json': { schema: PathInviteLinkResponseSchema } }
        },
        400: { description: 'Invalid request body' },
        401: { description: 'Unauthorized' },
        403: { description: 'Forbidden' },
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

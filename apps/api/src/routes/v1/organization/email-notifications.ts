import {
  ZPublicApiEmailNotificationsResponse,
  ZPublicApiUpdateEmailNotifications
} from '@cio/utils/validation/public-api';
import {
  getPublicApiEmailNotificationsService,
  updatePublicApiEmailNotificationsService
} from '@api/services/v1/organization/email-notifications';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, itemResponse, jsonResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from '../courses/docs';
import { EMAIL_NOTIFICATIONS_TAG, ORGANIZATION_CACHE_CONTROL } from './docs';

const EmailNotificationsResponse = itemResponse(ZPublicApiEmailNotificationsResponse);

const ORG_MEMBER_RULE = 'the API key creator must be a member of the organization';

export const v1EmailNotificationsRouter = new Hono()
  .get(
    '/',
    describeRoute({
      description: `Get the key creator's own email notification preferences and, for an org admin, the organization defaults (null otherwise); ${ORG_MEMBER_RULE}.`,
      tags: [EMAIL_NOTIFICATIONS_TAG],
      responses: {
        200: jsonResponse('Email notification preferences', EmailNotificationsResponse),
        401: errorResponses.unauthorized,
        403: { description: 'Missing the organization:read scope, or the key creator is not a member' },
        429: mcpRateLimitResponse
      }
    }),
    async (c) => {
      try {
        const preferences = await getPublicApiEmailNotificationsService(c.get('orgId')!, c.get('actorId'));

        c.header('Cache-Control', ORGANIZATION_CACHE_CONTROL);
        return c.json({ success: true, data: preferences }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to fetch email notification preferences');
      }
    }
  )
  .patch(
    '/',
    describeRoute({
      description: `Turn email notifications on or off: personal for the key creator, organization for everyone (org admin only). Omitted keys keep their values; ${ORG_MEMBER_RULE}.`,
      tags: [EMAIL_NOTIFICATIONS_TAG],
      responses: {
        200: jsonResponse('Email notification preferences updated', EmailNotificationsResponse),
        400: { description: 'Invalid body, or no fields to update' },
        401: errorResponses.unauthorized,
        403: {
          description:
            'Missing the organization:write scope, the key creator is not a member, or organization was sent by someone who is not an org admin'
        },
        429: mcpRateLimitResponse
      }
    }),
    validator('json', ZPublicApiUpdateEmailNotifications),
    async (c) => {
      try {
        const preferences = await updatePublicApiEmailNotificationsService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: preferences }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to update email notification preferences');
      }
    }
  );

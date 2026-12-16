import {
  ZPublicApiOriginalitySettingsResponse,
  ZPublicApiUpdateOriginalitySettings
} from '@cio/utils/validation/public-api';
import {
  getPublicApiOriginalitySettingsService,
  updatePublicApiOriginalitySettingsService
} from '@api/services/v1/organization/originality';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, itemResponse, jsonResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from '../courses/docs';
import {
  ORG_ADMIN_RULE,
  ORIGINALITY_TAG,
  organizationForbiddenResponse,
  organizationPlanForbiddenResponse
} from './docs';

const SettingsResponse = itemResponse(ZPublicApiOriginalitySettingsResponse);

export const v1OriginalitySettingsRouter = new Hono()
  .get(
    '/',
    describeRoute({
      description: `Get the organization's Originality settings and whether its plan includes Originality; ${ORG_ADMIN_RULE}.`,
      tags: [ORIGINALITY_TAG],
      responses: {
        200: jsonResponse('Settings, readable on every plan', SettingsResponse),
        401: errorResponses.unauthorized,
        403: organizationForbiddenResponse('organization:read'),
        429: mcpRateLimitResponse
      }
    }),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const settings = await getPublicApiOriginalitySettingsService(orgId, actorId);

        return c.json({ success: true, data: settings }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to fetch originality settings');
      }
    }
  )
  .patch(
    '/',
    describeRoute({
      description: `Change the organization's Originality settings; omitted fields keep their values; ${ORG_ADMIN_RULE}.`,
      tags: [ORIGINALITY_TAG],
      responses: {
        200: jsonResponse('Settings saved; they apply to checks that start from now on', SettingsResponse),
        400: { description: 'Invalid body, or no fields to update' },
        401: errorResponses.unauthorized,
        403: organizationPlanForbiddenResponse,
        429: mcpRateLimitResponse
      }
    }),
    validator('json', ZPublicApiUpdateOriginalitySettings),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const settings = await updatePublicApiOriginalitySettingsService(orgId, actorId, c.req.valid('json'));

        return c.json({ success: true, data: settings }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to update originality settings');
      }
    }
  );

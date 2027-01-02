import { ZPublicApiUpdateKbSiteSettings } from '@cio/utils/validation/public-api';
import { getPublicApiKbSiteSettingsService, updatePublicApiKbSiteSettingsService } from '@api/services/v1/kb';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, jsonResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from '../courses/docs';
import { KB_ADMIN_RULE, KB_SITE_TAG, KbSiteSettingsResponse, kbForbiddenResponses } from './docs';

export const v1KbSiteSettingsRouter = new Hono()
  .get(
    '/',
    describeRoute({
      description:
        'Read the help center settings: address, layout, theme, accent, breadcrumbs, home page and feature toggles; the key creator must be an org member.',
      tags: [KB_SITE_TAG],
      responses: {
        200: jsonResponse('Help center settings, with defaults for anything never saved', KbSiteSettingsResponse),
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.read,
        429: mcpRateLimitResponse
      }
    }),
    async (c) => {
      try {
        const settings = await getPublicApiKbSiteSettingsService(c.get('orgId')!, c.get('actorId'));

        return c.json({ success: true, data: settings }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to load help center settings');
      }
    }
  )
  .patch(
    '/',
    describeRoute({
      description: `Change help center settings, keeping the fields you leave out; ${KB_ADMIN_RULE}.`,
      tags: [KB_SITE_TAG],
      responses: {
        200: jsonResponse('Help center settings after the change', KbSiteSettingsResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.adminWrite,
        429: mcpRateLimitResponse
      }
    }),
    validator('json', ZPublicApiUpdateKbSiteSettings),
    async (c) => {
      try {
        const settings = await updatePublicApiKbSiteSettingsService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: settings }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to save help center settings');
      }
    }
  );

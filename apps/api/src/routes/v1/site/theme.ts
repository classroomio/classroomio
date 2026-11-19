import { ZPublicApiSetSiteTheme } from '@cio/utils/validation/public-api';
import { setPublicApiSiteThemeService } from '@api/services/v1/site/theme';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, jsonResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from '../courses/docs';
import { ORG_ADMIN_RULE, SITE_TAG, SiteThemeResponse, siteForbiddenResponse, siteNotFoundResponse } from './docs';

export const v1SiteThemeRouter = new Hono().put(
  '/',
  describeRoute({
    description: `Set the site theme in the working copy; ${ORG_ADMIN_RULE}. Non-free presets and overrides need a paid plan.`,
    tags: [SITE_TAG],
    responses: {
      200: jsonResponse('Theme saved', SiteThemeResponse),
      400: errorResponses.badRequest,
      401: errorResponses.unauthorized,
      403: siteForbiddenResponse('site:write', true),
      404: siteNotFoundResponse('it does not exist'),
      429: mcpRateLimitResponse
    }
  }),
  validator('json', ZPublicApiSetSiteTheme),
  async (c) => {
    try {
      const orgId = c.get('orgId')!;
      const actorId = c.get('actorId');
      const payload = c.req.valid('json');
      const result = await setPublicApiSiteThemeService(orgId, actorId, payload);

      return c.json({ success: true, data: result }, 200);
    } catch (error) {
      return handlePublicApiError(c, error, 'Failed to set site theme');
    }
  }
);

import { ZPublicApiSetSiteChrome } from '@cio/utils/validation/public-api';
import { getPublicApiSiteChromeService, setPublicApiSiteChromeService } from '@api/services/v1/site/chrome';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, jsonResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from '../courses/docs';
import {
  ORG_ADMIN_RULE,
  SITE_CACHE_CONTROL,
  SITE_TAG,
  SiteChromeResponse,
  siteChromeInvalidResponse,
  siteForbiddenResponse,
  siteNotFoundResponse
} from './docs';

export const v1SiteChromeRouter = new Hono()
  .get(
    '/',
    describeRoute({
      description: `Get the site's working header, announcement bar, footer, cookie banner and floating contact; ${ORG_ADMIN_RULE}.`,
      tags: [SITE_TAG],
      responses: {
        200: jsonResponse('The working chrome, which is not live until a person publishes it', SiteChromeResponse),
        401: errorResponses.unauthorized,
        403: siteForbiddenResponse('site:read'),
        404: siteNotFoundResponse('it does not exist'),
        429: mcpRateLimitResponse
      }
    }),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const result = await getPublicApiSiteChromeService(orgId, actorId);

        c.header('Cache-Control', SITE_CACHE_CONTROL);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to get site chrome');
      }
    }
  )
  .put(
    '/',
    describeRoute({
      description: `Replace the whole working chrome, so read it first and send it back changed; ${ORG_ADMIN_RULE}.`,
      tags: [SITE_TAG],
      responses: {
        200: jsonResponse('Chrome saved', SiteChromeResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: siteForbiddenResponse('site:write'),
        404: siteNotFoundResponse('it does not exist'),
        422: siteChromeInvalidResponse,
        429: mcpRateLimitResponse
      }
    }),
    validator('json', ZPublicApiSetSiteChrome),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const payload = c.req.valid('json');
        const result = await setPublicApiSiteChromeService(orgId, actorId, payload);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to set site chrome');
      }
    }
  );

import { getPublicApiSiteChecksService } from '@api/services/v1/site/checks';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute } from 'hono-openapi';
import { errorResponses, jsonResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from '../courses/docs';
import {
  ORG_ADMIN_RULE,
  SITE_CACHE_CONTROL,
  SITE_TAG,
  SiteChecksResponse,
  siteForbiddenResponse,
  siteNotFoundResponse
} from './docs';

export const v1SiteChecksRouter = new Hono().get(
  '/',
  describeRoute({
    description: `Run the pre-publish checks over every page's working copy and the chrome; ${ORG_ADMIN_RULE}. Errors block publishing.`,
    tags: [SITE_TAG],
    responses: {
      200: jsonResponse('Errors that block publishing and warnings that do not', SiteChecksResponse),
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
      const result = await getPublicApiSiteChecksService(orgId, actorId);

      c.header('Cache-Control', SITE_CACHE_CONTROL);

      return c.json({ success: true, data: result }, 200);
    } catch (error) {
      return handlePublicApiError(c, error, 'Failed to run site checks');
    }
  }
);

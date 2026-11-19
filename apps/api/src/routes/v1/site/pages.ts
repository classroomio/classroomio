import { ZPublicApiCreateSitePage, ZPublicApiSitePageParam } from '@cio/utils/validation/public-api';
import {
  createPublicApiSitePageService,
  getPublicApiSitePageService,
  listPublicApiSitePagesService
} from '@api/services/v1/site/pages';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, jsonResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from '../courses/docs';
import {
  ORG_ADMIN_RULE,
  SITE_CACHE_CONTROL,
  SITE_TAG,
  SitePageResponse,
  SitePagesResponse,
  siteForbiddenResponse,
  siteNotFoundResponse
} from './docs';

export const v1SitePagesRouter = new Hono()
  .get(
    '/',
    describeRoute({
      description: `List the site pages with the theme; ${ORG_ADMIN_RULE}.`,
      tags: [SITE_TAG],
      responses: {
        200: jsonResponse('Site theme and every page, without page content', SitePagesResponse),
        401: errorResponses.unauthorized,
        403: siteForbiddenResponse('site:read'),
        404: siteNotFoundResponse('it has no pages yet'),
        429: mcpRateLimitResponse
      }
    }),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const result = await listPublicApiSitePagesService(orgId, actorId);

        c.header('Cache-Control', SITE_CACHE_CONTROL);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list site pages');
      }
    }
  )
  .post(
    '/',
    describeRoute({
      description: `Create a blank public custom page; ${ORG_ADMIN_RULE}. Custom pages need a paid plan.`,
      tags: [SITE_TAG],
      responses: {
        201: jsonResponse('Page created with an empty working copy', SitePageResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: siteForbiddenResponse('site:write', true),
        404: siteNotFoundResponse('it does not exist'),
        409: { description: 'Another page already uses this slug (SITE_SLUG_TAKEN)' },
        422: { description: 'The slug is reserved by the platform (SITE_SLUG_RESERVED)' },
        429: mcpRateLimitResponse
      }
    }),
    validator('json', ZPublicApiCreateSitePage),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const payload = c.req.valid('json');
        const page = await createPublicApiSitePageService(orgId, actorId, payload);

        return c.json({ success: true, data: page }, 201);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to create site page');
      }
    }
  )
  .get(
    '/:pageId',
    describeRoute({
      description: `Get a page with its working copy and picked courses; ${ORG_ADMIN_RULE}.`,
      tags: [SITE_TAG],
      responses: {
        200: jsonResponse('The page with its unpublished working copy', SitePageResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: siteForbiddenResponse('site:read'),
        404: siteNotFoundResponse('the page does not exist'),
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiSitePageParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const { pageId } = c.req.valid('param');
        const page = await getPublicApiSitePageService(orgId, actorId, pageId);

        c.header('Cache-Control', SITE_CACHE_CONTROL);

        return c.json({ success: true, data: page }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to get site page');
      }
    }
  );

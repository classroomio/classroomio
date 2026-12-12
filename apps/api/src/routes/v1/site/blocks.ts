import {
  ZPublicApiInsertSiteBlocks,
  ZPublicApiSiteBlockParam,
  ZPublicApiSitePageParam,
  ZPublicApiUpdateSiteBlock
} from '@cio/utils/validation/public-api';
import {
  insertPublicApiSiteBlocksService,
  removePublicApiSiteBlockService,
  updatePublicApiSiteBlockService
} from '@api/services/v1/site/blocks';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, jsonResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from '../courses/docs';
import {
  ORG_ADMIN_RULE,
  SITE_TAG,
  SiteBlocksInsertedResponse,
  SiteDraftSavedResponse,
  siteForbiddenResponse,
  siteInvalidResponse,
  siteNotFoundResponse
} from './docs';

export const v1SiteBlocksRouter = new Hono()
  .post(
    '/:pageId/blocks',
    describeRoute({
      description: `Insert blocks into a page's working copy at a position; ${ORG_ADMIN_RULE}. Nothing goes live until a person publishes.`,
      tags: [SITE_TAG],
      responses: {
        200: jsonResponse('Working copy saved; the new block ids are in the order sent', SiteBlocksInsertedResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: siteForbiddenResponse('site:write', true),
        404: siteNotFoundResponse('the page or target column does not exist'),
        409: { description: 'Another editor kept saving the page during the retries (SITE_DRAFT_CONFLICT); retry' },
        422: siteInvalidResponse,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiSitePageParam),
    validator('json', ZPublicApiInsertSiteBlocks),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const { pageId } = c.req.valid('param');
        const payload = c.req.valid('json');
        const result = await insertPublicApiSiteBlocksService(orgId, actorId, pageId, payload);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to insert site blocks');
      }
    }
  )
  .patch(
    '/:pageId/blocks/:blockId',
    describeRoute({
      description: `Change one block's props, variant or style in the working copy; ${ORG_ADMIN_RULE}.`,
      tags: [SITE_TAG],
      responses: {
        200: jsonResponse('Working copy saved', SiteDraftSavedResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: siteForbiddenResponse('site:write', true),
        404: siteNotFoundResponse('the page or block does not exist'),
        409: { description: 'Another editor kept saving the page during the retries (SITE_DRAFT_CONFLICT); retry' },
        422: siteInvalidResponse,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiSiteBlockParam),
    validator('json', ZPublicApiUpdateSiteBlock),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const { pageId, blockId } = c.req.valid('param');
        const payload = c.req.valid('json');
        const result = await updatePublicApiSiteBlockService(orgId, actorId, pageId, blockId, payload);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to update site block');
      }
    }
  )
  .delete(
    '/:pageId/blocks/:blockId',
    describeRoute({
      description: `Remove one block from the working copy, and its section when it was the last block; ${ORG_ADMIN_RULE}.`,
      tags: [SITE_TAG],
      responses: {
        200: jsonResponse('Working copy saved', SiteDraftSavedResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: siteForbiddenResponse('site:write'),
        404: siteNotFoundResponse('the page or block does not exist'),
        409: { description: 'Another editor kept saving the page during the retries (SITE_DRAFT_CONFLICT); retry' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiSiteBlockParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const { pageId, blockId } = c.req.valid('param');
        const result = await removePublicApiSiteBlockService(orgId, actorId, pageId, blockId);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to remove site block');
      }
    }
  );

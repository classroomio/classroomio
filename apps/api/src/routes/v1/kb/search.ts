import { ZPublicApiKbSearchQuery } from '@cio/utils/validation/public-api';
import { searchPublicApiKbPagesService } from '@api/services/v1/kb';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, jsonResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from '../courses/docs';
import { KB_MEMBER_RULE, KB_SEARCH_TAG, KbSearchResponse, kbForbiddenResponses } from './docs';

export const v1KbSearchRouter = new Hono().get(
  '/',
  describeRoute({
    description: `Full-text search over Knowledge Base page titles and text, best match first; ${KB_MEMBER_RULE}.`,
    tags: [KB_SEARCH_TAG],
    responses: {
      200: jsonResponse(
        'Matching pages with a highlighted snippet; students see their own pages and published pages in member and public spaces',
        KbSearchResponse
      ),
      400: errorResponses.badRequest,
      401: errorResponses.unauthorized,
      403: kbForbiddenResponses.read,
      429: mcpRateLimitResponse
    }
  }),
  validator('query', ZPublicApiKbSearchQuery),
  async (c) => {
    try {
      const hits = await searchPublicApiKbPagesService(c.get('orgId')!, c.get('actorId'), c.req.valid('query'));

      return c.json({ success: true, data: hits }, 200);
    } catch (error) {
      return handlePublicApiError(c, error, 'Failed to search pages');
    }
  }
);

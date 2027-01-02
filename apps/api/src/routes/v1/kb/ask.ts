import { ZPublicApiKbAsk } from '@cio/utils/validation/public-api';
import { askPublicApiKbService } from '@api/services/v1/kb';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, jsonResponse } from '@api/utils/openapi/responses';
import { createRateLimiter } from '@api/middlewares/rate-limiter';
import { kbAiEnabledMiddleware } from '@api/middlewares/kb-ai';
import { publicApiKeyGenerator } from '@api/utils/redis/key-generators';
import { KB_MEMBER_RULE, KB_SEARCH_TAG, KbAskResponse, kbForbiddenResponses } from './docs';

/** Each question calls a paid model, so the limits refuse when Redis cannot decide. */
const askKeyRateLimiter = createRateLimiter({
  maxRequests: 20,
  keyGenerator: (c) => `kb_ask_api_key:${publicApiKeyGenerator(c)}`,
  failClosed: true,
  scope: 'route'
});
const askOrgRateLimiter = createRateLimiter({
  maxRequests: 120,
  keyGenerator: (c) => `kb_ask_api_org:${c.get('orgId') ?? ''}`,
  failClosed: true,
  scope: 'route'
});

export const v1KbAskRouter = new Hono().post(
  '/',
  describeRoute({
    description: `Answer a question from the Knowledge Base with cited pages, using the org's AI credits; ${KB_MEMBER_RULE}.`,
    tags: [KB_SEARCH_TAG],
    responses: {
      200: jsonResponse('The answer and its sources, or answered false with the closest pages', KbAskResponse),
      400: errorResponses.badRequest,
      401: errorResponses.unauthorized,
      402: { description: 'The organization has no AI credits left' },
      403: kbForbiddenResponses.ask,
      503: { description: 'Rate limiting is unavailable; try again' },
      429: { description: 'Too many questions (20 a minute per key, 120 per organization), or an MCP rate limit' }
    }
  }),
  kbAiEnabledMiddleware,
  askKeyRateLimiter,
  askOrgRateLimiter,
  validator('json', ZPublicApiKbAsk),
  async (c) => {
    try {
      const answer = await askPublicApiKbService(c.get('orgId')!, c.get('actorId'), c.req.valid('json'));

      return c.json({ success: true, data: answer }, 200);
    } catch (error) {
      return handlePublicApiError(c, error, 'Failed to answer the question');
    }
  }
);

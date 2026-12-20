import { ZPublicApiTranscriptionResponse, ZPublicApiUpdateTranscription } from '@cio/utils/validation/public-api';
import {
  getPublicApiTranscriptionService,
  updatePublicApiTranscriptionService
} from '@api/services/v1/organization/transcription';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, itemResponse, jsonResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from '../courses/docs';
import { ORG_TEAM_RULE } from '../analytics/docs';
import { ORG_ADMIN_RULE, ORGANIZATION_CACHE_CONTROL, TRANSCRIPTION_TAG, organizationForbiddenResponse } from './docs';

const TranscriptionResponse = itemResponse(ZPublicApiTranscriptionResponse);

export const v1TranscriptionRouter = new Hono()
  .get(
    '/',
    describeRoute({
      description: `Get whether video transcription is on and the account's transcription minutes; ${ORG_TEAM_RULE}.`,
      tags: [TRANSCRIPTION_TAG],
      responses: {
        200: jsonResponse('Transcription setting and minutes', TranscriptionResponse),
        401: errorResponses.unauthorized,
        403: organizationForbiddenResponse('organization:read'),
        429: mcpRateLimitResponse
      }
    }),
    async (c) => {
      try {
        const summary = await getPublicApiTranscriptionService(c.get('orgId')!, c.get('actorId'));

        c.header('Cache-Control', ORGANIZATION_CACHE_CONTROL);
        return c.json({ success: true, data: summary }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to fetch transcription settings');
      }
    }
  )
  .patch(
    '/',
    describeRoute({
      description: `Turn video transcription on or off for the organization; ${ORG_ADMIN_RULE}. It is off by default.`,
      tags: [TRANSCRIPTION_TAG],
      responses: {
        200: jsonResponse('Transcription setting updated', TranscriptionResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: organizationForbiddenResponse('organization:write'),
        429: mcpRateLimitResponse
      }
    }),
    validator('json', ZPublicApiUpdateTranscription),
    async (c) => {
      try {
        const summary = await updatePublicApiTranscriptionService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: summary }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to update transcription settings');
      }
    }
  );

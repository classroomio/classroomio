import {
  ZPublicApiTranscriptionHistoryQuery,
  ZPublicApiTranscriptionHistoryResponse,
  ZPublicApiTranscriptionResponse,
  ZPublicApiUpdateTranscription
} from '@cio/utils/validation/public-api';
import {
  getPublicApiTranscriptionHistoryService,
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
const TranscriptionHistoryResponse = itemResponse(ZPublicApiTranscriptionHistoryResponse);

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
  .get(
    '/history',
    describeRoute({
      summary: 'List transcription history',
      description: `List a page of transcribed videos and bought packs, newest first; ${ORG_ADMIN_RULE}. Other than the primary organization, you see only your own videos and no packs.`,
      tags: [TRANSCRIPTION_TAG],
      responses: {
        200: jsonResponse('Transcription history', TranscriptionHistoryResponse),
        401: errorResponses.unauthorized,
        403: organizationForbiddenResponse('organization:read'),
        429: mcpRateLimitResponse
      }
    }),
    validator('query', ZPublicApiTranscriptionHistoryQuery),
    async (c) => {
      try {
        const history = await getPublicApiTranscriptionHistoryService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('query')
        );

        c.header('Cache-Control', ORGANIZATION_CACHE_CONTROL);
        return c.json({ success: true, data: history }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to fetch transcription history');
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

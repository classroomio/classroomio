import { ZPublicApiKbSourceParam } from '@cio/utils/validation/public-api';
import {
  disconnectPublicApiKbSourceService,
  getPublicApiKbSourceService,
  listPublicApiKbSourcesService,
  syncPublicApiKbSourceService
} from '@api/services/v1/kb';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, jsonResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from '../courses/docs';
import {
  KB_ADMIN_RULE,
  KB_SOURCES_TAG,
  KB_TEAM_RULE,
  KbSourceDetailResponse,
  KbSourceDisconnectResponse,
  KbSourcesResponse,
  kbForbiddenResponses
} from './docs';

const sourceNotFound = { description: 'Source not found in this organization (KB_SOURCE_NOT_FOUND)' };

export const v1KbSourcesRouter = new Hono()
  .get(
    '/',
    describeRoute({
      description: `List the Notion and Confluence sources that sync pages into the Knowledge Base; ${KB_TEAM_RULE}.`,
      tags: [KB_SOURCES_TAG],
      responses: {
        200: jsonResponse('Sources with page counts and any run in progress', KbSourcesResponse),
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.teamRead,
        429: mcpRateLimitResponse
      }
    }),
    async (c) => {
      try {
        const sources = await listPublicApiKbSourcesService(c.get('orgId')!, c.get('actorId'));

        return c.json({ success: true, data: sources }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list sources');
      }
    }
  )
  .get(
    '/:sourceId',
    describeRoute({
      description: `Get a source with what it syncs and its recent runs; ${KB_TEAM_RULE}.`,
      tags: [KB_SOURCES_TAG],
      responses: {
        200: jsonResponse('Source', KbSourceDetailResponse),
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.teamRead,
        404: sourceNotFound,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiKbSourceParam),
    async (c) => {
      try {
        const source = await getPublicApiKbSourceService(c.get('orgId')!, c.get('actorId'), c.req.valid('param'));

        return c.json({ success: true, data: source }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to load source');
      }
    }
  )
  .post(
    '/:sourceId/sync',
    describeRoute({
      description: `Start a sync of a source now; it runs in the background; ${KB_ADMIN_RULE}.`,
      tags: [KB_SOURCES_TAG],
      responses: {
        200: jsonResponse('Source with the queued sync as its active run', KbSourceDetailResponse),
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.sourceAdminWrite,
        404: sourceNotFound,
        409: { description: 'An import or sync is already running (KB_SOURCE_RUN_ACTIVE)' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiKbSourceParam),
    async (c) => {
      try {
        const source = await syncPublicApiKbSourceService(c.get('orgId')!, c.get('actorId'), c.req.valid('param'));

        return c.json({ success: true, data: source }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to start sync');
      }
    }
  )
  .delete(
    '/:sourceId',
    describeRoute({
      description: `Disconnect a source and delete its stored credential; synced pages stay and become editable; ${KB_ADMIN_RULE}.`,
      tags: [KB_SOURCES_TAG],
      responses: {
        200: jsonResponse('Source disconnected', KbSourceDisconnectResponse),
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.sourceAdminWrite,
        404: sourceNotFound,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiKbSourceParam),
    async (c) => {
      try {
        const result = await disconnectPublicApiKbSourceService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param')
        );

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to disconnect source');
      }
    }
  );

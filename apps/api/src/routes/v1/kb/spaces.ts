import {
  ZPublicApiCreateKbSpace,
  ZPublicApiKbSpaceParam,
  ZPublicApiReorderKbSpaces,
  ZPublicApiUpdateKbSpace
} from '@cio/utils/validation/public-api';
import {
  createPublicApiKbSpaceService,
  getPublicApiKbSpaceService,
  listPublicApiKbSpacesService,
  reorderPublicApiKbSpacesService,
  updatePublicApiKbSpaceService
} from '@api/services/v1/kb';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, jsonResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from '../courses/docs';
import {
  KB_MEMBER_RULE,
  KB_SPACES_TAG,
  KB_TEAM_RULE,
  KbSpaceResponse,
  KbSpacesResponse,
  kbForbiddenResponses
} from './docs';

const spaceNotFound = { description: 'Space not found, or the key creator cannot see it' };

export const v1KbSpacesRouter = new Hono()
  .get(
    '/',
    describeRoute({
      description: `List Knowledge Base spaces in sidebar order; ${KB_MEMBER_RULE}.`,
      tags: [KB_SPACES_TAG],
      responses: {
        200: jsonResponse(
          'Spaces: every space for admins and tutors, member and public spaces for others',
          KbSpacesResponse
        ),
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.read,
        429: mcpRateLimitResponse
      }
    }),
    async (c) => {
      try {
        const spaces = await listPublicApiKbSpacesService(c.get('orgId')!, c.get('actorId'));

        return c.json({ success: true, data: spaces }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list spaces');
      }
    }
  )
  .post(
    '/',
    describeRoute({
      description: `Create a Knowledge Base space; ${KB_TEAM_RULE}.`,
      tags: [KB_SPACES_TAG],
      responses: {
        201: jsonResponse('Space created', KbSpaceResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.teamWrite,
        429: mcpRateLimitResponse
      }
    }),
    validator('json', ZPublicApiCreateKbSpace),
    async (c) => {
      try {
        const space = await createPublicApiKbSpaceService(c.get('orgId')!, c.get('actorId'), c.req.valid('json'));

        return c.json({ success: true, data: space }, 201);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to create space');
      }
    }
  )
  .put(
    '/order',
    describeRoute({
      description: `Set the sidebar order of Knowledge Base spaces; ${KB_TEAM_RULE}.`,
      tags: [KB_SPACES_TAG],
      responses: {
        200: jsonResponse('Every space in its new order', KbSpacesResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.teamWrite,
        429: mcpRateLimitResponse
      }
    }),
    validator('json', ZPublicApiReorderKbSpaces),
    async (c) => {
      try {
        const spaces = await reorderPublicApiKbSpacesService(c.get('orgId')!, c.get('actorId'), c.req.valid('json'));

        return c.json({ success: true, data: spaces }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to reorder spaces');
      }
    }
  )
  .get(
    '/:spaceId',
    describeRoute({
      description: `Get one Knowledge Base space; ${KB_MEMBER_RULE}.`,
      tags: [KB_SPACES_TAG],
      responses: {
        200: jsonResponse('Space returned', KbSpaceResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.read,
        404: spaceNotFound,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiKbSpaceParam),
    async (c) => {
      try {
        const space = await getPublicApiKbSpaceService(c.get('orgId')!, c.get('actorId'), c.req.valid('param'));

        return c.json({ success: true, data: space }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to get space');
      }
    }
  )
  .patch(
    '/:spaceId',
    describeRoute({
      description: `Rename a Knowledge Base space, change its icon, or change who can read it; ${KB_TEAM_RULE}.`,
      tags: [KB_SPACES_TAG],
      responses: {
        200: jsonResponse('Space updated', KbSpaceResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: kbForbiddenResponses.teamWrite,
        404: spaceNotFound,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiKbSpaceParam),
    validator('json', ZPublicApiUpdateKbSpace),
    async (c) => {
      try {
        const space = await updatePublicApiKbSpaceService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: space }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to update space');
      }
    }
  );

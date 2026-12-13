import {
  ZPublicApiAcademyIdParam,
  ZPublicApiAcademyListResponse,
  ZPublicApiAcademyResponse,
  ZPublicApiCreateAcademy,
  ZPublicApiDeletedAcademyResponse
} from '@cio/utils/validation/public-api';
import {
  createAcademyService,
  deleteAcademyService,
  listAcademiesService
} from '@api/services/v1/organization/academies';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, itemResponse, jsonResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from '../courses/docs';
import { ACADEMIES_TAG, ORG_ADMIN_RULE, organizationForbiddenResponse } from './docs';

const PRIMARY_RULE = `${ORG_ADMIN_RULE}, and the key must belong to the primary academy`;
const academiesWriteForbidden = {
  description: `${organizationForbiddenResponse('organization:write').description}, or the key's organization is not the primary academy (code NOT_PRIMARY_WORKSPACE)`
};

export const v1AcademiesRouter = new Hono()
  .get(
    '/',
    describeRoute({
      description: `List the academies of the account with how many the plan allows; ${PRIMARY_RULE}.`,
      tags: [ACADEMIES_TAG],
      responses: {
        200: jsonResponse('Academies and the plan allowance', itemResponse(ZPublicApiAcademyListResponse)),
        401: errorResponses.unauthorized,
        403: {
          description: `${organizationForbiddenResponse('organization:read').description}, or the key's organization is not the primary academy (code NOT_PRIMARY_WORKSPACE)`
        },
        429: mcpRateLimitResponse
      }
    }),
    async (c) => {
      try {
        const result = await listAcademiesService(c.get('orgId')!, c.get('actorId'));

        c.header('Cache-Control', 'private, no-store');
        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to fetch academies');
      }
    }
  )
  .post(
    '/',
    describeRoute({
      description: `Create an additional academy, with the key creator as its admin; ${PRIMARY_RULE}.`,
      tags: [ACADEMIES_TAG],
      responses: {
        201: jsonResponse('Academy created', itemResponse(ZPublicApiAcademyResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        402: { description: 'The plan allows only one academy (code PLAN_UPGRADE_REQUIRED)' },
        403: academiesWriteForbidden,
        409: {
          description:
            'The account reached its academy limit (code WORKSPACE_LIMIT_REACHED) or the site name is taken (code SITENAME_EXISTS)'
        },
        429: mcpRateLimitResponse
      }
    }),
    validator('json', ZPublicApiCreateAcademy),
    async (c) => {
      try {
        const academy = await createAcademyService(c.get('orgId')!, c.get('actorId'), c.req.valid('json'));

        return c.json({ success: true, data: academy }, 201);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to create academy');
      }
    }
  )
  .delete(
    '/:academyId',
    describeRoute({
      description: `Delete an additional academy; ${PRIMARY_RULE}. The primary academy cannot be deleted.`,
      tags: [ACADEMIES_TAG],
      responses: {
        200: jsonResponse('Academy deleted', itemResponse(ZPublicApiDeletedAcademyResponse)),
        400: { description: 'The academy is the primary one (code WORKSPACE_IS_PRIMARY)' },
        401: errorResponses.unauthorized,
        403: academiesWriteForbidden,
        404: { description: 'No such academy in this account (code WORKSPACE_NOT_FOUND)' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiAcademyIdParam),
    async (c) => {
      try {
        const { academyId } = c.req.valid('param');
        const result = await deleteAcademyService(c.get('orgId')!, c.get('actorId'), academyId);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to delete academy');
      }
    }
  );

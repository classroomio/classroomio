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

const PRIMARY_RULE = `${ORG_ADMIN_RULE}, and the key must belong to the primary organization`;
const academiesWriteForbidden = {
  description: `${organizationForbiddenResponse('organization:write').description}, or the key's organization is not the primary one (code NOT_PRIMARY_ORGANIZATION)`
};

export const v1AcademiesRouter = new Hono()
  .get(
    '/',
    describeRoute({
      description: `List the organizations of the account with how many the plan allows; ${PRIMARY_RULE}.`,
      tags: [ACADEMIES_TAG],
      responses: {
        200: jsonResponse('Organizations and the plan allowance', itemResponse(ZPublicApiAcademyListResponse)),
        401: errorResponses.unauthorized,
        403: {
          description: `${organizationForbiddenResponse('organization:read').description}, or the key's organization is not the primary one (code NOT_PRIMARY_ORGANIZATION)`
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
        return handlePublicApiError(c, error, 'Failed to fetch organizations');
      }
    }
  )
  .post(
    '/',
    describeRoute({
      description: `Create an additional organization, with the key creator as its admin; ${PRIMARY_RULE}.`,
      tags: [ACADEMIES_TAG],
      responses: {
        201: jsonResponse('Organization created', itemResponse(ZPublicApiAcademyResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        402: { description: 'The plan allows only one organization (code PLAN_UPGRADE_REQUIRED)' },
        403: academiesWriteForbidden,
        409: {
          description:
            'The account reached its organization limit (code ORGANIZATION_LIMIT_REACHED) or the site name is taken (code SITENAME_EXISTS)'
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
        return handlePublicApiError(c, error, 'Failed to create organization');
      }
    }
  )
  .delete(
    '/:academyId',
    describeRoute({
      description: `Delete an additional organization with its members, groups, quizzes, contacts and deleted courses in one step; ${PRIMARY_RULE}. The primary organization cannot be deleted, and an organization that still has courses must have them deleted first.`,
      tags: [ACADEMIES_TAG],
      responses: {
        200: jsonResponse('Organization deleted', itemResponse(ZPublicApiDeletedAcademyResponse)),
        400: { description: 'The organization is the primary one (code ORGANIZATION_IS_PRIMARY)' },
        401: errorResponses.unauthorized,
        403: academiesWriteForbidden,
        404: { description: 'No such organization in this account (code ORGANIZATION_NOT_FOUND)' },
        409: { description: 'The organization still has courses (code ORGANIZATION_HAS_COURSES)' },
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
        return handlePublicApiError(c, error, 'Failed to delete organization');
      }
    }
  );

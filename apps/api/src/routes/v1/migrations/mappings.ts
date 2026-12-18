import {
  ZPublicApiMigrationMappingResponse,
  ZPublicApiMigrationMappingsQuery,
  ZPublicApiMigrationParam
} from '@cio/utils/validation/public-api';
import { describeRoute, validator } from 'hono-openapi';

import { listMigrationMappingsService } from '@api/services/v1/migrations';
import { handlePublicApiError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';
import { errorResponses, jsonResponse, paginatedResponse } from '@api/utils/openapi/responses';
import { MIGRATION_RULE, MIGRATIONS_TAG, migrationForbidden } from './docs';

export const v1MigrationMappingsRouter = new Hono().get(
  '/',
  describeRoute({
    description: `List which ClassroomIO item each source item of this migration's source system became; ${MIGRATION_RULE}.`,
    tags: [MIGRATIONS_TAG],
    responses: {
      200: jsonResponse(
        'Mappings, ordered by kind and source id',
        paginatedResponse(ZPublicApiMigrationMappingResponse)
      ),
      400: errorResponses.badRequest,
      401: errorResponses.unauthorized,
      403: migrationForbidden('migration:read'),
      404: { description: 'No migration with this id in your organization' }
    }
  }),
  validator('param', ZPublicApiMigrationParam),
  validator('query', ZPublicApiMigrationMappingsQuery),
  async (c) => {
    try {
      const { items, pagination } = await listMigrationMappingsService(
        c.get('orgId')!,
        c.get('actorId'),
        c.req.valid('param'),
        c.req.valid('query')
      );

      return c.json({ success: true, data: items, pagination }, 200);
    } catch (error) {
      return handlePublicApiError(c, error, 'Failed to list migration mappings');
    }
  }
);

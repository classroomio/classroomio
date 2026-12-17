import { ZPublicApiCreateMigrationUpload, ZPublicApiMigrationUploadResponse } from '@cio/utils/validation/public-api';
import { describeRoute, validator } from 'hono-openapi';

import { createMigrationUploadService } from '@api/services/v1/migrations';
import { handlePublicApiError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';
import { errorResponses, itemResponse, jsonResponse } from '@api/utils/openapi/responses';
import { MIGRATION_RULE, MIGRATIONS_TAG, migrationForbidden } from './docs';

export const v1MigrationUploadsRouter = new Hono().post(
  '/',
  describeRoute({
    description: `Get a link to upload a .json package or .imscc Common Cartridge export, then send its uploadId in uploadIds; .mbz Moodle backups cannot be imported yet; ${MIGRATION_RULE}.`,
    tags: [MIGRATIONS_TAG],
    responses: {
      201: jsonResponse('Upload link', itemResponse(ZPublicApiMigrationUploadResponse)),
      400: errorResponses.badRequest,
      401: errorResponses.unauthorized,
      403: migrationForbidden('migration:write'),
      413: { description: 'The file is over the upload limit (UPLOAD_MAX_MIGRATION_MB, 500 MB by default)' }
    }
  }),
  validator('json', ZPublicApiCreateMigrationUpload),
  async (c) => {
    try {
      const upload = await createMigrationUploadService(c.get('orgId')!, c.get('actorId'), c.req.valid('json'));

      return c.json({ success: true, data: upload }, 201);
    } catch (error) {
      return handlePublicApiError(c, error, 'Failed to create migration upload');
    }
  }
);

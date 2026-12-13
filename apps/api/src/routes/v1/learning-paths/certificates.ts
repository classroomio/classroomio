import {
  ZPublicApiDownloadLearningPathCertificateQuery,
  ZPublicApiLearningPathMemberParam,
  ZPublicApiLearningPathParam,
  ZPublicApiListLearningPathCertificatesQuery
} from '@cio/utils/validation/public-api';
import {
  downloadPublicApiLearningPathCertificateService,
  listPublicApiLearningPathCertificatesService
} from '@api/services/v1/learning-paths';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { errorResponses } from '@api/utils/openapi/responses';
import { slugifyForFilename } from '@api/utils/certificate';
import { describeRoute, validator } from 'hono-openapi';

import {
  LEARNING_PATH_CERTIFICATES_TAG,
  PATH_TEAM_RULE,
  PathCertificateFileResponse,
  PathCertificatesResponseSchema,
  learningPathForbiddenResponses,
  learningPathNotFoundResponse
} from './docs';

const CONTENT_TYPES = { pdf: 'application/pdf', png: 'image/png' } as const;

export const v1LearningPathCertificatesRouter = new Hono()
  .get(
    '/:pathId/certificates',
    describeRoute({
      description: `List the certificates issued for a learning path, newest first, with each recipient; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_CERTIFICATES_TAG],
      responses: {
        200: {
          description: 'Issued certificates returned, valid and revoked',
          content: { 'application/json': { schema: PathCertificatesResponseSchema } }
        },
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.teamRead,
        404: learningPathNotFoundResponse
      }
    }),
    validator('param', ZPublicApiLearningPathParam),
    validator('query', ZPublicApiListLearningPathCertificatesQuery),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const query = c.req.valid('query');
        const result = await listPublicApiLearningPathCertificatesService(orgId, actorId, params, query);

        return c.json({ success: true, data: result.items, pagination: result.pagination }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list learning path certificates');
      }
    }
  )
  .get(
    '/:pathId/certificates/:memberId/download',
    describeRoute({
      description: `Download the certificate a path member earned as a PDF or PNG, rendered with the path's current design; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_CERTIFICATES_TAG],
      responses: {
        200: PathCertificateFileResponse,
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.certificateDownload,
        404: { description: 'Learning path not found, or the member has no valid certificate for this path' }
      }
    }),
    validator('param', ZPublicApiLearningPathMemberParam),
    validator('query', ZPublicApiDownloadLearningPathCertificateQuery),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const query = c.req.valid('query');
        const { file, format, pathName } = await downloadPublicApiLearningPathCertificateService(
          orgId,
          actorId,
          params,
          query
        );

        c.header('Content-Type', CONTENT_TYPES[format]);
        c.header('Content-Disposition', `attachment; filename="certificate-${slugifyForFilename(pathName)}.${format}"`);

        return c.body(
          new ReadableStream({
            start(controller) {
              controller.enqueue(file);
              controller.close();
            }
          }),
          200
        );
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to download learning path certificate');
      }
    }
  );

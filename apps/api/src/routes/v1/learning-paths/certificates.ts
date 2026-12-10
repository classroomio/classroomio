import {
  ZPublicApiCertificateMetadata,
  ZPublicApiDownloadLearningPathCertificateQuery,
  ZPublicApiLearningPathCertificateIdParam,
  ZPublicApiLearningPathMemberParam,
  ZPublicApiLearningPathParam,
  ZPublicApiListLearningPathCertificatesQuery,
  ZPublicApiRevokeCertificate
} from '@cio/utils/validation/public-api';
import {
  downloadPublicApiLearningPathCertificateService,
  getPublicApiLearningPathCertificateDetailsService,
  listPublicApiLearningPathCertificatesService,
  reinstatePublicApiLearningPathCertificateService,
  revokePublicApiLearningPathCertificateService,
  updatePublicApiLearningPathCertificateMetadataService
} from '@api/services/v1/learning-paths';
import { assertAutomationActor } from '@api/services/v1/shared';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { errorResponses } from '@api/utils/openapi/responses';
import { slugifyForFilename } from '@api/utils/certificate';
import { describeRoute, validator } from 'hono-openapi';

import {
  LEARNING_PATH_CERTIFICATES_TAG,
  PATH_TEAM_RULE,
  PathCertificateActionResponseSchema,
  PathCertificateDetailResponseSchema,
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
      description: `List the certificates issued for a learning path, newest first, with each recipient, verify code, status and expiry; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_CERTIFICATES_TAG],
      responses: {
        200: {
          description: 'Issued certificates returned, valid, expired and revoked',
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
  )
  .get(
    '/:pathId/certificates/:certificateId',
    describeRoute({
      description: `Get an issued path certificate with its verify code, status, dates, metadata and revoke history; ${PATH_TEAM_RULE}.`,
      tags: [LEARNING_PATH_CERTIFICATES_TAG],
      responses: {
        200: {
          description: 'Certificate details',
          content: { 'application/json': { schema: PathCertificateDetailResponseSchema } }
        },
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.teamRead,
        404: { description: 'Learning path or certificate not found' }
      }
    }),
    validator('param', ZPublicApiLearningPathCertificateIdParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const result = await getPublicApiLearningPathCertificateDetailsService(orgId, actorId, params);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to fetch learning path certificate details');
      }
    }
  )
  .post(
    '/:pathId/certificates/:certificateId/revoke',
    describeRoute({
      description: `Revoke an issued path certificate with a required reason; ${PATH_TEAM_RULE}. The key creator is recorded as who revoked it.`,
      tags: [LEARNING_PATH_CERTIFICATES_TAG],
      responses: {
        200: {
          description: 'Certificate revoked',
          content: { 'application/json': { schema: PathCertificateActionResponseSchema } }
        },
        400: { description: 'Certificate already revoked or invalid body' },
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.teamWrite,
        404: { description: 'Learning path or certificate not found' }
      }
    }),
    validator('param', ZPublicApiLearningPathCertificateIdParam),
    validator('json', ZPublicApiRevokeCertificate),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        assertAutomationActor(actorId);
        const params = c.req.valid('param');
        const payload = c.req.valid('json');
        const result = await revokePublicApiLearningPathCertificateService(orgId, actorId, params, payload);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to revoke learning path certificate');
      }
    }
  )
  .post(
    '/:pathId/certificates/:certificateId/reinstate',
    describeRoute({
      description: `Reinstate a revoked path certificate; ${PATH_TEAM_RULE}. The earlier revocation stays in its history.`,
      tags: [LEARNING_PATH_CERTIFICATES_TAG],
      responses: {
        200: {
          description: 'Certificate reinstated',
          content: { 'application/json': { schema: PathCertificateActionResponseSchema } }
        },
        400: { description: 'Certificate is not revoked' },
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.teamWrite,
        404: { description: 'Learning path or certificate not found' }
      }
    }),
    validator('param', ZPublicApiLearningPathCertificateIdParam),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        assertAutomationActor(actorId);
        const params = c.req.valid('param');
        const result = await reinstatePublicApiLearningPathCertificateService(orgId, actorId, params);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to reinstate learning path certificate');
      }
    }
  )
  .put(
    '/:pathId/certificates/:certificateId/metadata',
    describeRoute({
      description: `Replace the custom metadata (up to 5 keys) on a path certificate; ${PATH_TEAM_RULE}. Revoked certificates cannot be edited.`,
      tags: [LEARNING_PATH_CERTIFICATES_TAG],
      responses: {
        200: {
          description: 'Metadata updated',
          content: { 'application/json': { schema: PathCertificateActionResponseSchema } }
        },
        400: { description: 'Certificate is revoked or invalid body' },
        401: errorResponses.unauthorized,
        403: learningPathForbiddenResponses.certificateDownload,
        404: { description: 'Learning path or certificate not found' }
      }
    }),
    validator('param', ZPublicApiLearningPathCertificateIdParam),
    validator('json', ZPublicApiCertificateMetadata),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const params = c.req.valid('param');
        const payload = c.req.valid('json');
        const result = await updatePublicApiLearningPathCertificateMetadataService(orgId, actorId, params, payload);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to update learning path certificate metadata');
      }
    }
  );

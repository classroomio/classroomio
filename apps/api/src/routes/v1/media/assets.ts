import {
  ZPublicApiAssetUploadResponse,
  ZPublicApiCreateAsset,
  ZPublicApiCreateDocumentUpload
} from '@cio/utils/validation/public-api';

import { createPublicApiAssetUploadService, createPublicApiDocumentUploadService } from '@api/services/v1/media/assets';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { MEDIA_WRITE_RULE } from './docs';
import { errorResponses, itemResponse, jsonResponse } from '@api/utils/openapi/responses';

const AssetUploadResponse = itemResponse(ZPublicApiAssetUploadResponse);

export const v1AssetsRouter = new Hono()
  .post(
    '/',
    describeRoute({
      description: `Reserve an asset and get a URL to upload its bytes to; ${MEDIA_WRITE_RULE}.`,
      tags: ['Public API Assets'],
      responses: {
        201: jsonResponse(
          'Asset reserved: PUT the bytes to uploadUrl, then reference assetId when attaching the asset',
          AssetUploadResponse
        ),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: {
          description:
            "Automation key is missing the media:write scope, or the organization has reached its plan's storage limit (STORAGE_LIMIT_REACHED)"
        },
        413: { description: 'Declared byteSize exceeds the upload limit' }
      }
    }),
    validator('json', ZPublicApiCreateAsset),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const payload = c.req.valid('json');
        const result = await createPublicApiAssetUploadService(orgId, actorId, payload);

        return c.json({ success: true, data: result }, 201);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to reserve an asset upload');
      }
    }
  )
  .post(
    '/documents',
    describeRoute({
      description: `Reserve a document for a document block and get a URL to upload its bytes to; ${MEDIA_WRITE_RULE}.`,
      tags: ['Public API Assets'],
      responses: {
        201: jsonResponse(
          'Document reserved: PUT the bytes to uploadUrl, then add a document block with assetId',
          AssetUploadResponse
        ),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: {
          description:
            "Automation key is missing the media:write scope, or the organization has reached its plan's storage limit (STORAGE_LIMIT_REACHED)"
        },
        413: { description: 'Declared byteSize exceeds the document limit' }
      }
    }),
    validator('json', ZPublicApiCreateDocumentUpload),
    async (c) => {
      try {
        const result = await createPublicApiDocumentUploadService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: result }, 201);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to reserve a document upload');
      }
    }
  );

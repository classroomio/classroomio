import {
  ZPublicApiAssetThumbnails,
  ZPublicApiAssetUploadResponse,
  ZPublicApiCreateAsset,
  ZPublicApiCreateDocumentUpload,
  ZPublicApiRegenerateThumbnailsResponse,
  ZPublicApiSelectAssetThumbnail
} from '@cio/utils/validation/public-api';
import * as z from 'zod';

import { createPublicApiAssetUploadService, createPublicApiDocumentUploadService } from '@api/services/v1/media/assets';
import {
  getPublicApiAssetThumbnailsService,
  regeneratePublicApiAssetThumbnailsService,
  selectPublicApiAssetThumbnailService
} from '@api/services/v1/media/thumbnails';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { MEDIA_WRITE_RULE } from './docs';
import { errorResponses, itemResponse, jsonResponse } from '@api/utils/openapi/responses';

const AssetUploadResponse = itemResponse(ZPublicApiAssetUploadResponse);
const AssetThumbnailsResponse = itemResponse(ZPublicApiAssetThumbnails);
const RegenerateThumbnailsResponse = itemResponse(ZPublicApiRegenerateThumbnailsResponse);
const ZAssetIdParam = z.object({ assetId: z.string().uuid() });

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
  )
  .get(
    '/:assetId/thumbnails',
    describeRoute({
      description: `Get a video's current thumbnail and the generated frames to choose from; ${MEDIA_WRITE_RULE}.`,
      tags: ['Public API Assets'],
      responses: {
        200: jsonResponse('The video thumbnails', AssetThumbnailsResponse),
        401: errorResponses.unauthorized,
        403: { description: 'Automation key is missing the media:write scope' },
        404: { description: 'No video with this id in the organization' }
      }
    }),
    validator('param', ZAssetIdParam),
    async (c) => {
      try {
        const result = await getPublicApiAssetThumbnailsService(c.get('orgId')!, c.req.valid('param').assetId);

        return c.json({ success: true, data: result });
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to get the video thumbnails');
      }
    }
  )
  .post(
    '/:assetId/thumbnails/regenerate',
    describeRoute({
      description: `Cut new thumbnail frames from an uploaded video, in the background, on Growth plans and above; ${MEDIA_WRITE_RULE}.`,
      tags: ['Public API Assets'],
      responses: {
        202: jsonResponse(
          'Frames are being generated: read the thumbnails again once the job is done',
          RegenerateThumbnailsResponse
        ),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: {
          description: 'Automation key is missing the media:write scope, or UPGRADE_REQUIRED: the plan is below Growth'
        },
        404: { description: 'No video with this id in the organization' },
        409: { description: 'A media job is already running for this video' }
      }
    }),
    validator('param', ZAssetIdParam),
    async (c) => {
      try {
        const result = await regeneratePublicApiAssetThumbnailsService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param').assetId
        );

        return c.json({ success: true, data: result }, 202);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to regenerate the video thumbnails');
      }
    }
  )
  .put(
    '/:assetId/thumbnail',
    describeRoute({
      description: `Choose the thumbnail a video shows everywhere: one of its candidates or an uploaded image; ${MEDIA_WRITE_RULE}.`,
      tags: ['Public API Assets'],
      responses: {
        200: jsonResponse('The thumbnail is set', AssetThumbnailsResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: { description: 'Automation key is missing the media:write scope' },
        404: { description: 'No video with this id in the organization' }
      }
    }),
    validator('param', ZAssetIdParam),
    validator('json', ZPublicApiSelectAssetThumbnail),
    async (c) => {
      try {
        const result = await selectPublicApiAssetThumbnailService(
          c.get('orgId')!,
          c.req.valid('param').assetId,
          c.req.valid('json').url
        );

        return c.json({ success: true, data: result });
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to set the video thumbnail');
      }
    }
  );

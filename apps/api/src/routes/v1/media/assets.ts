import {
  ZPublicApiAsset,
  ZPublicApiAssetParam,
  ZPublicApiAssetThumbnails,
  ZPublicApiAssetsQuery,
  ZPublicApiAssetUploadResponse,
  ZPublicApiCompleteAssetUploadResponse,
  ZPublicApiCreateAsset,
  ZPublicApiCreateDocumentUpload,
  ZPublicApiImportVideo,
  ZPublicApiImportVideoResponse,
  ZPublicApiRegenerateThumbnailsResponse,
  ZPublicApiSelectAssetThumbnail,
  ZPublicApiTranscribeAssetResponse,
  ZPublicApiUpdateAsset
} from '@cio/utils/validation/public-api';

import {
  completePublicApiVideoUploadService,
  createPublicApiAssetUploadService,
  createPublicApiDocumentUploadService,
  deletePublicApiAssetService,
  getPublicApiAssetService,
  listPublicApiAssetsService,
  updatePublicApiAssetService
} from '@api/services/v1/media/assets';
import {
  getPublicApiAssetThumbnailsService,
  regeneratePublicApiAssetThumbnailsService,
  selectPublicApiAssetThumbnailService
} from '@api/services/v1/media/thumbnails';
import { transcribePublicApiAssetService } from '@api/services/v1/media/transcription';
import { importPublicApiVideoService } from '@api/services/v1/media/import';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { MEDIA_ADMIN_RULE, MEDIA_TEAM_RULE, MEDIA_WRITE_RULE } from './docs';
import { errorResponses, itemResponse, jsonResponse, paginatedResponse } from '@api/utils/openapi/responses';

const AssetUploadResponse = itemResponse(ZPublicApiAssetUploadResponse);
const CompleteAssetUploadResponse = itemResponse(ZPublicApiCompleteAssetUploadResponse);
const AssetThumbnailsResponse = itemResponse(ZPublicApiAssetThumbnails);
const TranscribeAssetResponse = itemResponse(ZPublicApiTranscribeAssetResponse);
const RegenerateThumbnailsResponse = itemResponse(ZPublicApiRegenerateThumbnailsResponse);
const AssetResponse = itemResponse(ZPublicApiAsset);
const ASSET_NOT_FOUND = { description: 'No asset with this id in the organization' };
const ImportVideoResponse = itemResponse(ZPublicApiImportVideoResponse);

export const v1AssetsRouter = new Hono()
  .get(
    '/',
    describeRoute({
      description: `Search the media library, newest first, by kind, status, title or description; ${MEDIA_TEAM_RULE}.`,
      tags: ['Public API Assets'],
      responses: {
        200: jsonResponse('Assets returned', paginatedResponse(ZPublicApiAsset)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: { description: 'Missing the media:write scope, or the key creator is not an org admin or tutor' }
      }
    }),
    validator('query', ZPublicApiAssetsQuery),
    async (c) => {
      try {
        const result = await listPublicApiAssetsService(c.get('orgId')!, c.get('actorId'), c.req.valid('query'));

        return c.json({ success: true, data: result.items, pagination: result.pagination });
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list assets');
      }
    }
  )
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
    '/import',
    describeRoute({
      description: `Download a video from a link that needs no sign-in into the media library, in the background; ${MEDIA_WRITE_RULE}.`,
      tags: ['Public API Assets'],
      responses: {
        202: jsonResponse('Link checked and download queued', ImportVideoResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: {
          description:
            "Automation key is missing the media:write scope, or the organization has reached its plan's storage limit (STORAGE_LIMIT_REACHED)"
        },
        413: { description: 'The linked file exceeds the maximum video file size' },
        422: {
          description: 'The link is not allowed, cannot be downloaded without signing in, or does not point to a video'
        },
        429: { description: 'The organization already has the maximum number of imports running' },
        503: { description: 'The background job queue is unavailable' }
      }
    }),
    validator('json', ZPublicApiImportVideo),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const payload = c.req.valid('json');
        const result = await importPublicApiVideoService(orgId, actorId, payload);

        return c.json({ success: true, data: result }, 202);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to import the video');
      }
    }
  )
  .post(
    '/:assetId/complete',
    describeRoute({
      description: `Mark a reserved video uploaded for streaming and the media library. Safe to repeat if processing could not be queued; ${MEDIA_WRITE_RULE}.`,
      tags: ['Public API Assets'],
      responses: {
        200: jsonResponse('Upload completed and processing queued', CompleteAssetUploadResponse),
        400: { description: 'The asset is not an uploaded video' },
        401: errorResponses.unauthorized,
        403: { description: 'Automation key is missing the media:write scope' },
        404: { description: 'No asset with this id in the organization' },
        409: { description: 'No file has been uploaded to the asset yet, or the video is still being imported' },
        413: { description: 'The uploaded file exceeds the upload limit' },
        503: {
          description:
            'The upload was recorded but media processing or the encode could not be queued; call complete again with the same assetId'
        }
      }
    }),
    validator('param', ZPublicApiAssetParam),
    async (c) => {
      try {
        const result = await completePublicApiVideoUploadService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param').assetId
        );

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to complete the video upload');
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
    validator('param', ZPublicApiAssetParam),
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
    validator('param', ZPublicApiAssetParam),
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
  .post(
    '/:assetId/transcribe',
    describeRoute({
      description:
        'Transcribe a video in the background, using transcription minutes each time; the key creator must be an org admin or tutor.',
      tags: ['Public API Assets'],
      responses: {
        202: jsonResponse('Transcription queued: read the asset again once the job is done', TranscribeAssetResponse),
        400: { description: 'The asset is not a video that can be transcribed' },
        401: errorResponses.unauthorized,
        402: {
          description:
            'TRANSCRIPTION_MINUTES_EXHAUSTED: the account has fewer minutes left than the video needs. Buy more in the dashboard'
        },
        403: {
          description:
            'Missing the media:write scope, the key creator is not an org admin or tutor, or TRANSCRIPTION_DISABLED: transcription is off'
        },
        404: { description: 'No video with this id in the organization' },
        409: { description: 'A media job is already running for this video' },
        503: { description: 'Transcription is not configured on this server' }
      }
    }),
    validator('param', ZPublicApiAssetParam),
    async (c) => {
      try {
        const result = await transcribePublicApiAssetService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param').assetId
        );

        return c.json({ success: true, data: result }, 202);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to start the transcription');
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
    validator('param', ZPublicApiAssetParam),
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
  )
  .get(
    '/:assetId',
    describeRoute({
      description: `Get one asset from the media library; ${MEDIA_TEAM_RULE}.`,
      tags: ['Public API Assets'],
      responses: {
        200: jsonResponse('The asset', AssetResponse),
        401: errorResponses.unauthorized,
        403: { description: 'Missing the media:write scope, or the key creator is not an org admin or tutor' },
        404: ASSET_NOT_FOUND
      }
    }),
    validator('param', ZPublicApiAssetParam),
    async (c) => {
      try {
        const result = await getPublicApiAssetService(c.get('orgId')!, c.get('actorId'), c.req.valid('param'));

        return c.json({ success: true, data: result });
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to get the asset');
      }
    }
  )
  .patch(
    '/:assetId',
    describeRoute({
      description: `Rename an asset, change its description or archive it; ${MEDIA_TEAM_RULE}.`,
      tags: ['Public API Assets'],
      responses: {
        200: jsonResponse('The updated asset', AssetResponse),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: { description: 'Missing the media:write scope, or the key creator is not an org admin or tutor' },
        404: ASSET_NOT_FOUND
      }
    }),
    validator('param', ZPublicApiAssetParam),
    validator('json', ZPublicApiUpdateAsset),
    async (c) => {
      try {
        const result = await updatePublicApiAssetService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: result });
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to update the asset');
      }
    }
  )
  .delete(
    '/:assetId',
    describeRoute({
      description: `Delete an asset that no lesson, exercise or activity still uses; ${MEDIA_ADMIN_RULE}.`,
      tags: ['Public API Assets'],
      responses: {
        200: jsonResponse('The deleted asset', AssetResponse),
        401: errorResponses.unauthorized,
        403: { description: 'Missing the media:write scope, or the key creator is not an org admin' },
        404: ASSET_NOT_FOUND,
        409: { description: 'The asset is still in use (ASSET_IN_USE)' }
      }
    }),
    validator('param', ZPublicApiAssetParam),
    async (c) => {
      try {
        const result = await deletePublicApiAssetService(c.get('orgId')!, c.get('actorId'), c.req.valid('param'));

        return c.json({ success: true, data: result });
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to delete the asset');
      }
    }
  );

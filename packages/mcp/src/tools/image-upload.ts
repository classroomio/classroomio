import * as z from 'zod';
import {
  ZPublicApiCreateDocumentUpload,
  ZPublicApiCreateImageUpload,
  ZPublicApiSelectAssetThumbnail
} from '@cio/utils/validation/public-api';
import { ZAssetListQuery, ZAssetUpdate } from '@cio/utils/validation/assets';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import { DESTRUCTIVE, jsonContent, READ_ONLY, withNotes, WRITE_IDEMPOTENT } from './tool-text';

const CREATE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false };

export const ZCreateImageUploadToolInput = ZPublicApiCreateImageUpload.extend({
  purpose: withNotes(ZPublicApiCreateImageUpload.shape.purpose, [
    'Default limits: content 5 MB (lesson image blocks, exercise option images), cover 0.5 MB (course banner, dashboard banner, login background, favicon), avatar 2 MB (logo, profile and instructor photos, certificate images).'
  ]),
  byteSize: withNotes(ZPublicApiCreateImageUpload.shape.byteSize, [
    'Send exactly this many bytes to uploadUrl; a different size is refused by storage.'
  ])
});

export const ZCreateDocumentUploadToolInput = ZPublicApiCreateDocumentUpload;

export const ZListAssetsToolInput = ZAssetListQuery.extend({
  search: z.string().trim().max(200).optional()
});

export const ZAssetToolInput = z.object({
  assetId: z.string().uuid().describe('The asset id, as returned by list_assets.')
});

export const ZAssetThumbnailsToolInput = ZAssetToolInput;

export const ZUpdateAssetToolInput = ZAssetToolInput.extend(ZAssetUpdate.shape);

export const ZSetAssetThumbnailToolInput = ZAssetThumbnailsToolInput.extend(ZPublicApiSelectAssetThumbnail.shape);

export function registerImageUploadTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'list_assets',
    "List the organization's media library assets with kind, status, search and pagination filters.",
    ZListAssetsToolInput.shape as unknown as ZodRawShapeCompat,
    READ_ONLY,
    async (args) => {
      return jsonContent(await apiClient.listAssets(ZListAssetsToolInput.parse(args)));
    }
  );

  server.tool(
    'get_asset',
    'Get one media library asset by id.',
    ZAssetToolInput.shape as unknown as ZodRawShapeCompat,
    READ_ONLY,
    async (args) => {
      const { assetId } = ZAssetToolInput.parse(args);
      return jsonContent(await apiClient.getAsset(assetId));
    }
  );

  server.tool(
    'update_asset',
    'Partially update a media library asset. Omitted fields keep their values; metadata replaces all stored metadata.',
    ZUpdateAssetToolInput.shape as unknown as ZodRawShapeCompat,
    WRITE_IDEMPOTENT,
    async (args) => {
      const { assetId, ...payload } = ZUpdateAssetToolInput.parse(args);
      return jsonContent(await apiClient.updateAsset(assetId, payload));
    }
  );

  server.tool(
    'delete_asset',
    'Delete an unused media library asset. Fails with 409 ASSET_IN_USE while anything uses it; ask the user first.',
    ZAssetToolInput.shape as unknown as ZodRawShapeCompat,
    DESTRUCTIVE,
    async (args) => {
      const { assetId } = ZAssetToolInput.parse(args);
      return jsonContent(await apiClient.deleteAsset(assetId));
    }
  );

  server.tool(
    'create_image_upload',
    'Get an upload URL for a jpg, png, gif or webp image and the permanent public url it will be served at, for image blocks, exercise options, banners, logos and any other image field. PUT the file to uploadUrl with Content-Type equal to mimeType and no authorization header, then use url.',
    ZCreateImageUploadToolInput.shape as unknown as ZodRawShapeCompat,
    CREATE,
    async (args) => {
      const payload = ZCreateImageUploadToolInput.parse(args);
      return jsonContent(await apiClient.createImageUpload(payload));
    }
  );

  server.tool(
    'create_document_upload',
    'Reserve a document (pdf, docx, doc, csv, ipynb, xlsx, xls or py) and get an upload URL for it. PUT the file to uploadUrl with Content-Type equal to mimeType and no authorization header, then add it to a lesson with add_lesson_block as { "type": "document", "document": { "assetId": "..." } }.',
    ZCreateDocumentUploadToolInput.shape as unknown as ZodRawShapeCompat,
    CREATE,
    async (args) => {
      const payload = ZCreateDocumentUploadToolInput.parse(args);
      return jsonContent(await apiClient.createDocumentUpload(payload));
    }
  );

  server.tool(
    'get_asset_thumbnails',
    "Get a video's current thumbnail, the generated frames to choose from, and whether new frames can be generated (false for YouTube, Vimeo and other linked videos).",
    ZAssetThumbnailsToolInput.shape as unknown as ZodRawShapeCompat,
    READ_ONLY,
    async (args) => {
      const { assetId } = ZAssetThumbnailsToolInput.parse(args);
      return jsonContent(await apiClient.getAssetThumbnails(assetId));
    }
  );

  server.tool(
    'regenerate_asset_thumbnails',
    'Cut new thumbnail frames from an uploaded video in the background. Call get_asset_thumbnails after a few seconds to read the new candidates, then pick one with set_asset_thumbnail. Fails for videos that are not uploads, and with 409 while another job runs on this same video; otherwise it runs immediately, with no organization-wide wait.',
    ZAssetThumbnailsToolInput.shape as unknown as ZodRawShapeCompat,
    CREATE,
    async (args) => {
      const { assetId } = ZAssetThumbnailsToolInput.parse(args);
      return jsonContent(await apiClient.regenerateAssetThumbnails(assetId));
    }
  );

  server.tool(
    'set_asset_thumbnail',
    'Choose the thumbnail a video shows in every lesson, course page and player. url is one of the candidates from get_asset_thumbnails, or the url of an image from create_image_upload.',
    ZSetAssetThumbnailToolInput.shape as unknown as ZodRawShapeCompat,
    CREATE,
    async (args) => {
      const { assetId, url } = ZSetAssetThumbnailToolInput.parse(args);
      return jsonContent(await apiClient.setAssetThumbnail(assetId, { url }));
    }
  );
}

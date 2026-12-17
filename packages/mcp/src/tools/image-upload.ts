import * as z from 'zod';
import {
  ZPublicApiCreateDocumentUpload,
  ZPublicApiCreateImageUpload,
  ZPublicApiSelectAssetThumbnail
} from '@cio/utils/validation/public-api';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import { jsonContent, READ_ONLY, withNotes } from './cohort-tool-text';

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

export const ZAssetThumbnailsToolInput = z.object({
  assetId: z.string().uuid().describe('The video asset id, as on a video block.')
});

export const ZSetAssetThumbnailToolInput = ZAssetThumbnailsToolInput.extend(ZPublicApiSelectAssetThumbnail.shape);

export function registerImageUploadTools(server: McpServer, apiClient: ClassroomIoApiClient) {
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
    'Cut new thumbnail frames from an uploaded video in the background; needs the Growth plan or above (403 UPGRADE_REQUIRED on Free, Starter and Early Adopter). Call get_asset_thumbnails after a few seconds to read the new candidates, then pick one with set_asset_thumbnail. Fails for videos that are not uploads, with 429 while any media job is active anywhere in the organization (checked first, even for a different asset), and otherwise with 409 while another job runs on this video.',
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

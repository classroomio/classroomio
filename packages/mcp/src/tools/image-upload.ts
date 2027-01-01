import * as z from 'zod';
import {
  ZPublicApiAssetParam,
  ZPublicApiAssetsQuery,
  ZPublicApiCreateDocumentUpload,
  ZPublicApiCreateImageUpload,
  ZPublicApiSelectAssetThumbnail,
  ZPublicApiUpdateAsset
} from '@cio/utils/validation/public-api';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import { DESTRUCTIVE, jsonContent, READ_ONLY, WRITE, withNotes } from './cohort-tool-text';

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

export const ZUpdateAssetToolInput = ZPublicApiAssetParam.extend(ZPublicApiUpdateAsset.shape);

export const ZCompleteVideoUploadToolInput = z.object({
  assetId: z.string().uuid().describe('The assetId returned when the video upload was reserved.')
});

export const ZAssetThumbnailsToolInput = z.object({
  assetId: z.string().uuid().describe('The video asset id, as on a video block.')
});

export const ZSetAssetThumbnailToolInput = ZAssetThumbnailsToolInput.extend(ZPublicApiSelectAssetThumbnail.shape);

export function registerImageUploadTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'create_image_upload',
    'Get an upload URL for a jpg, png, gif or webp image and the permanent public url it will be served at, for image blocks, exercise options, banners, logos and any other image field. PUT the file to uploadUrl with Content-Type equal to mimeType and no authorization header, then use url. An image used in an image block is added to the media library.',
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
    'list_assets',
    "Search the organization's media library, newest first. Filter by kind (image, html, video, document, audio, scorm, other), status, or search by title or description. Use it to reuse an existing image or HTML page instead of uploading a new one: take the asset id and pass it as the block's assetId.",
    ZPublicApiAssetsQuery.shape as unknown as ZodRawShapeCompat,
    READ_ONLY,
    async (args) => {
      return jsonContent(await apiClient.listAssets(ZPublicApiAssetsQuery.parse(args)));
    }
  );

  server.tool(
    'get_asset',
    'Get one media library asset: its kind, title, status, size, url and thumbnail.',
    ZPublicApiAssetParam.shape as unknown as ZodRawShapeCompat,
    READ_ONLY,
    async (args) => {
      const { assetId } = ZPublicApiAssetParam.parse(args);
      return jsonContent(await apiClient.getAsset(assetId));
    }
  );

  server.tool(
    'update_asset',
    'Rename a media library asset, change its description or archive it. Renaming an HTML page renames it in every lesson that uses it.',
    ZUpdateAssetToolInput.shape as unknown as ZodRawShapeCompat,
    WRITE,
    async (args) => {
      const { assetId, ...payload } = ZUpdateAssetToolInput.parse(args);
      return jsonContent(await apiClient.updateAsset(assetId, ZPublicApiUpdateAsset.parse(payload)));
    }
  );

  server.tool(
    'delete_asset',
    'Delete a media library asset that no lesson, exercise or activity still uses; fails with 409 while it is in use (an image used only in a lesson image block does not block it). Requires an org admin key creator.',
    ZPublicApiAssetParam.shape as unknown as ZodRawShapeCompat,
    DESTRUCTIVE,
    async (args) => {
      const { assetId } = ZPublicApiAssetParam.parse(args);
      return jsonContent(await apiClient.deleteAsset(assetId));
    }
  );

  server.tool(
    'complete_video_upload',
    'Start processing a reserved video once its bytes are uploaded: thumbnails and adaptive-bitrate encoding. It is also transcribed when automatic transcription is on and the account has enough minutes; otherwise call transcribe_video. The video then appears in the media library whether or not a lesson uses it. upload_video already does this; call it again with the same assetId when a completion failed, including a 503 that says processing could not be queued. Safe to repeat, and never upload the file again after it is reserved.',
    ZCompleteVideoUploadToolInput.shape as unknown as ZodRawShapeCompat,
    CREATE,
    async (args) => {
      const { assetId } = ZCompleteVideoUploadToolInput.parse(args);
      return jsonContent(await apiClient.completeAssetUpload(assetId));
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
    'Cut new thumbnail frames from an uploaded video in the background; needs the Growth plan or above (403 UPGRADE_REQUIRED on Free, Starter and Early Adopter). Call get_asset_thumbnails after a few seconds to read the new candidates, then pick one with set_asset_thumbnail. Fails for videos that are not uploads, and with 409 while another job runs on this same video; otherwise it runs immediately, with no organization-wide wait.',
    ZAssetThumbnailsToolInput.shape as unknown as ZodRawShapeCompat,
    CREATE,
    async (args) => {
      const { assetId } = ZAssetThumbnailsToolInput.parse(args);
      return jsonContent(await apiClient.regenerateAssetThumbnails(assetId));
    }
  );

  server.tool(
    'transcribe_video',
    "Transcribe an uploaded video, or fetch a YouTube video's captions, in the background; the API key creator must be an org admin or tutor. An upload uses transcription minutes on every call, including a video that already has a transcript, so check before calling it again. Fails with 403 TRANSCRIPTION_DISABLED while transcription is off for the organization (turn it on with update_transcription_settings), 402 TRANSCRIPTION_MINUTES_EXHAUSTED when the account has fewer minutes left than the video needs (minutes are bought in the dashboard), and 409 while another job runs on this video.",
    ZAssetThumbnailsToolInput.shape as unknown as ZodRawShapeCompat,
    CREATE,
    async (args) => {
      const { assetId } = ZAssetThumbnailsToolInput.parse(args);
      return jsonContent(await apiClient.transcribeVideo(assetId));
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

import * as z from 'zod';

import { ALLOWED_CONTENT_TYPES } from '../constants';
import { AssetArchiveStatus, AssetKind, AssetStatus } from '../assets/assets';
import { ZPublicApiPaginationQuery } from './pagination';

/**
 * Public request and response shapes for the asset upload resource. Defined
 * independently of the internal asset schemas: `assetId` is the only identifier
 * that crosses this boundary, so the storage layout stays free to change.
 */
export const ZPublicApiCreateAsset = z.object({
  kind: z.enum(['video']).describe('Only video uploads are supported today.'),
  fileName: z.string().min(1).max(255).describe('Original file name, used as the asset title.'),
  mimeType: z.enum(ALLOWED_CONTENT_TYPES).describe('Content type the upload will be sent with.'),
  byteSize: z
    .number()
    .int()
    .positive()
    .describe("Size of the file in bytes. Checked against the server's maximum video file size.")
});
export type TPublicApiCreateAsset = z.infer<typeof ZPublicApiCreateAsset>;

export const PUBLIC_API_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'text/csv',
  'application/x-ipynb+json',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/x-python'
] as const;

export const ZPublicApiCreateDocumentUpload = z.object({
  fileName: z.string().min(1).max(255).describe('Original file name, shown to learners on the document block.'),
  mimeType: z.enum(PUBLIC_API_DOCUMENT_MIME_TYPES).describe('Content type the upload will be sent with.'),
  byteSize: z
    .number()
    .int()
    .positive()
    .describe("Size of the file in bytes. Checked against the server's maximum document file size.")
});
export type TPublicApiCreateDocumentUpload = z.infer<typeof ZPublicApiCreateDocumentUpload>;

export const ZPublicApiAssetUploadResponse = z.object({
  assetId: z.string().uuid().describe('Reference this when attaching the asset to a lesson.'),
  uploadUrl: z
    .string()
    .describe(
      'Send the file bytes here with a single PUT and no authorization header, with a Content-Type that matches mimeType.'
    ),
  expiresAt: z.string().describe('ISO timestamp after which uploadUrl stops working.')
});
export type TPublicApiAssetUploadResponse = z.infer<typeof ZPublicApiAssetUploadResponse>;

export const ZPublicApiCompleteAssetUploadResponse = z.object({
  assetId: z.string().uuid(),
  status: z
    .string()
    .describe(
      'processing until the adaptive-bitrate encode finishes, then active, or failed if it could not finish. The video plays in the meantime either way.'
    ),
  hlsStatus: z.string().describe('Where the encode is: pending, converting, ready, failed or skipped.')
});
export type TPublicApiCompleteAssetUploadResponse = z.infer<typeof ZPublicApiCompleteAssetUploadResponse>;

export const PUBLIC_API_IMPORT_URL_MAX_LENGTH = 2048;

export const ZPublicApiImportVideo = z.object({
  url: z
    .string()
    .trim()
    .min(1)
    .max(PUBLIC_API_IMPORT_URL_MAX_LENGTH)
    .url()
    .refine((value) => /^https?:\/\//i.test(value), 'Use an http or https link')
    .describe(
      'A link that downloads the video without signing in, such as a Zoom link or a Google Drive file shared with Anyone with the link, including through its folder.'
    ),
  title: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .optional()
    .describe("Shown in the media library. Defaults to the downloaded file's name.")
});
export type TPublicApiImportVideo = z.infer<typeof ZPublicApiImportVideo>;

export const ZPublicApiImportVideoResponse = z.object({
  assetId: z.string().uuid().describe('Reference this when attaching the asset to a lesson once it is ready.'),
  title: z.string(),
  status: z
    .string()
    .describe(
      'processing while the video downloads and encodes, then active, or failed if the encode could not finish. A failed download removes the asset instead.'
    ),
  hlsStatus: z
    .string()
    .describe('none until the download finishes, then pending, converting, ready, failed or skipped.')
});
export type TPublicApiImportVideoResponse = z.infer<typeof ZPublicApiImportVideoResponse>;

export const ZPublicApiAssetThumbnails = z.object({
  assetId: z.string().uuid(),
  thumbnailUrl: z.string().nullable().describe('The thumbnail every lesson, course page and player shows, or null.'),
  candidates: z.array(z.string()).describe('Generated frames to choose from with the select call.'),
  canRegenerate: z.boolean().describe('False for videos that are not uploads, such as YouTube or Vimeo links.')
});
export type TPublicApiAssetThumbnails = z.infer<typeof ZPublicApiAssetThumbnails>;

export const ZPublicApiSelectAssetThumbnail = z.object({
  url: z
    .string()
    .min(1)
    .describe('One of the candidates, or the url of an image reserved with the image upload endpoint.')
});
export type TPublicApiSelectAssetThumbnail = z.infer<typeof ZPublicApiSelectAssetThumbnail>;

export const ZPublicApiRegenerateThumbnailsResponse = z.object({
  jobId: z.string().uuid().describe('The media job cutting the frames. Read the thumbnails again once it is done.'),
  status: z.string().describe('Job status when it was queued.')
});
export type TPublicApiRegenerateThumbnailsResponse = z.infer<typeof ZPublicApiRegenerateThumbnailsResponse>;

export const ZPublicApiAssetsQuery = ZPublicApiPaginationQuery.extend({
  kind: AssetKind.optional().describe('Only assets of this kind, such as image, html, video or document.'),
  status: AssetStatus.optional().describe(
    'Only assets with this status (active, archived, processing or failed). Default: all.'
  ),
  search: z.string().trim().max(200).optional().describe('Matches the asset title or description.')
});
export type TPublicApiAssetsQuery = z.infer<typeof ZPublicApiAssetsQuery>;

export const ZPublicApiAssetParam = z.object({ assetId: z.string().uuid().describe('The asset id.') });
export type TPublicApiAssetParam = z.infer<typeof ZPublicApiAssetParam>;

export const ZPublicApiUpdateAsset = z
  .object({
    title: z.string().trim().min(1).max(255).optional().describe('New title. For an HTML page this is its name.'),
    description: z.string().max(2000).optional().describe('New description.'),
    status: AssetArchiveStatus.optional().describe('Archive or restore the asset.')
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'Send at least one of title, description or status'
  });
export type TPublicApiUpdateAsset = z.infer<typeof ZPublicApiUpdateAsset>;

export const ZPublicApiAsset = z.object({
  id: z.string().uuid(),
  kind: AssetKind,
  provider: z.string().describe('Where the media comes from, such as upload, youtube or vimeo.'),
  title: z.string().nullable(),
  description: z.string().nullable(),
  status: AssetStatus.describe(
    'processing until pipeline work finishes, active once ready, failed if it could not finish, or archived.'
  ),
  mimeType: z.string().nullable(),
  byteSize: z.number().nullable().describe('Size in bytes; null for linked media.'),
  url: z.string().nullable().describe('Public address of an image, or the link of a linked video; null otherwise.'),
  thumbnailUrl: z.string().nullable(),
  durationSeconds: z.number().nullable(),
  isExternal: z.boolean().describe('True for linked media that is not stored by ClassroomIO.'),
  createdAt: z.string(),
  updatedAt: z.string().nullable()
});
export type TPublicApiAsset = z.infer<typeof ZPublicApiAsset>;

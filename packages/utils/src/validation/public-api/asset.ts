import * as z from 'zod';

import { ALLOWED_CONTENT_TYPES } from '../constants';
import { ZPublicApiPaginationQuery } from './pagination';

export const ZPublicApiAssetsQuery = ZPublicApiPaginationQuery.extend({
  kind: z
    .enum(['video', 'document', 'image', 'audio', 'other', 'scorm'])
    .optional()
    .describe('Only return assets of this kind.'),
  status: z.enum(['active', 'archived']).optional().describe('Only return assets in this state.'),
  search: z.string().trim().max(200).optional().describe('Matches the title, description or storage key.'),
  includeExternal: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .default(true)
    .describe('Set to false to omit externally hosted assets. Default: true.')
});
export type TPublicApiAssetsQuery = z.infer<typeof ZPublicApiAssetsQuery>;

export const ZPublicApiAssetParam = z.object({
  assetId: z.string().uuid().describe('Asset id, from GET /assets')
});
export type TPublicApiAssetParam = z.infer<typeof ZPublicApiAssetParam>;

export const ZPublicApiUpdateAsset = z.object({
  title: z.string().optional().describe('Library title; an empty string clears it.'),
  description: z.string().optional().describe('Library description; an empty string clears it.'),
  thumbnailUrl: z.string().url().optional().describe('Absolute URL of the thumbnail to show.'),
  durationSeconds: z.number().int().nonnegative().optional().describe('Media duration in seconds.'),
  aspectRatio: z.string().optional().describe('Display aspect ratio, such as 16:9.'),
  status: z.enum(['active', 'archived']).optional().describe('Whether the asset is active or archived.'),
  metadata: z
    .record(z.string(), z.unknown())
    .optional()
    .describe('Replacement metadata object; omitted metadata is unchanged.')
});
export type TPublicApiUpdateAsset = z.infer<typeof ZPublicApiUpdateAsset>;

export const ZPublicApiAsset = z.object({
  id: z.string().uuid(),
  kind: z.enum(['video', 'document', 'image', 'audio', 'other', 'scorm']),
  provider: z.enum(['upload', 'youtube', 'vimeo', 'generic', 'external_url', 'google_drive']),
  sourceUrl: z.string().nullable(),
  mimeType: z.string().nullable(),
  byteSize: z.number().nullable(),
  title: z.string().nullable(),
  description: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
  thumbnailCandidates: z.array(z.string()),
  durationSeconds: z.number().int().nullable(),
  aspectRatio: z.string().nullable(),
  isExternal: z.boolean(),
  status: z.enum(['active', 'archived', 'processing', 'pending']),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
  updatedAt: z.string().nullable()
});
export type TPublicApiAsset = z.infer<typeof ZPublicApiAsset>;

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
    .describe('Size of the file in bytes. Checked against the organization upload limit.')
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
    .describe('Size of the file in bytes. Checked against the organization document limit.')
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

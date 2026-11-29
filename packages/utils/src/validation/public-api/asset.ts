import * as z from 'zod';

import { ALLOWED_CONTENT_TYPES } from '../constants';

/**
 * Public request and response shapes for the asset upload resource. Defined
 * independently of the internal asset schemas: `assetId` is the only identifier
 * that crosses this boundary, so the storage layout stays free to change.
 */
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

const assetFile = {
  fileName: z.string().min(1).max(255).describe('Original file name, used as the asset title.'),
  byteSize: z
    .number()
    .int()
    .positive()
    .describe('Size of the file in bytes. Checked against the organization upload limit.')
};

export const ZPublicApiCreateVideoAsset = z.object({
  kind: z.literal('video').describe('A lesson video, encoded for streaming once attached.'),
  mimeType: z.enum(ALLOWED_CONTENT_TYPES).describe('Content type the upload will be sent with.'),
  ...assetFile
});

export const ZPublicApiCreateDocumentAsset = z.object({
  kind: z.literal('document').describe('A file learners download from a document block.'),
  mimeType: z.enum(PUBLIC_API_DOCUMENT_MIME_TYPES).describe('Content type the upload will be sent with.'),
  ...assetFile
});

export const ZPublicApiCreateAsset = z.discriminatedUnion('kind', [
  ZPublicApiCreateVideoAsset,
  ZPublicApiCreateDocumentAsset
]);
export type TPublicApiCreateAsset = z.infer<typeof ZPublicApiCreateAsset>;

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

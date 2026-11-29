import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname } from 'node:path';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import type { TPublicApiCreateAsset } from '@cio/utils/validation/public-api';

type TMimeTypeOf<TKind extends TPublicApiCreateAsset['kind']> = Extract<
  TPublicApiCreateAsset,
  { kind: TKind }
>['mimeType'];
import * as z from 'zod';

const VIDEO_MIME_TYPES: Record<string, TMimeTypeOf<'video'>> = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo',
  '.mkv': 'video/x-matroska'
};

const DOCUMENT_MIME_TYPES: Record<string, TMimeTypeOf<'document'>> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword',
  '.csv': 'text/csv',
  '.ipynb': 'application/x-ipynb+json',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xls': 'application/vnd.ms-excel',
  '.py': 'text/x-python'
};

function resolveMimeType<TMimeType>(filePath: string, mimeTypes: Record<string, TMimeType>, label: string): TMimeType {
  const extension = extname(filePath).toLowerCase();
  const mimeType = mimeTypes[extension];

  if (!mimeType) {
    throw new Error(
      `Unsupported ${label} extension "${extension || '(none)'}". Supported: ${Object.keys(mimeTypes).join(', ')}`
    );
  }

  return mimeType;
}

function fileNameFromPath(filePath: string): string {
  return filePath.split(/[\\/]/).pop() ?? filePath;
}

export const ZUploadVideoToolInput = z.object({
  filePath: z.string().min(1).describe('Absolute local path to the video file to upload.')
});

const uploadVideoShape = ZUploadVideoToolInput.shape as unknown as ZodRawShapeCompat;

export const ZUploadDocumentToolInput = z.object({
  filePath: z.string().min(1).describe('Absolute local path to the document to upload.')
});

export function registerMediaUploadTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'upload_video',
    'Upload a local video file (mp4, mov, avi, mkv) to ClassroomIO and return its assetId. Always attach it with create_lesson or update_lesson as { "type": "upload", "assetId": "..." } in videos[], which starts thumbnailing and adaptive-bitrate encoding, plus transcription when the server has it configured.',
    uploadVideoShape,
    async (args) => {
      const { filePath } = ZUploadVideoToolInput.parse(args);
      const mimeType = resolveMimeType(filePath, VIDEO_MIME_TYPES, 'video');
      const fileName = fileNameFromPath(filePath);

      // Reserve before reading: the API validates the declared size against the
      // organization's limit, so an oversized file is refused before it is
      // pulled into this process.
      const byteSize = (await stat(filePath)).size;
      const { assetId, uploadUrl } = await apiClient.createAssetUpload({
        kind: 'video',
        fileName,
        mimeType,
        byteSize
      });

      // Streamed rather than read into a Buffer: a large video would otherwise
      // sit in this process in full, and concurrent uploads would multiply that.
      await apiClient.putToPresignedUrl(uploadUrl, createReadStream(filePath), mimeType, byteSize);

      return jsonContent({ assetId, fileName, mimeType, byteSize });
    }
  );

  server.tool(
    'upload_document',
    'Upload a local document (pdf, docx, doc, csv, ipynb, xlsx, xls or py) to ClassroomIO and return its assetId. Add it to a lesson with add_lesson_block as { "type": "document", "document": { "assetId": "..." } }.',
    ZUploadDocumentToolInput.shape as unknown as ZodRawShapeCompat,
    async (args) => {
      const { filePath } = ZUploadDocumentToolInput.parse(args);
      const mimeType = resolveMimeType(filePath, DOCUMENT_MIME_TYPES, 'document');
      const fileName = fileNameFromPath(filePath);
      const byteSize = (await stat(filePath)).size;
      const { assetId, uploadUrl } = await apiClient.createAssetUpload({
        kind: 'document',
        fileName,
        mimeType,
        byteSize
      });

      await apiClient.putToPresignedUrl(uploadUrl, createReadStream(filePath), mimeType, byteSize);

      return jsonContent({ assetId, fileName, mimeType, byteSize });
    }
  );
}

function jsonContent(data: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data)
      }
    ]
  };
}

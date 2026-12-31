import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname } from 'node:path';

import { ClassroomIoApiError, type ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import type { TPublicApiCreateAsset, TPublicApiCreateDocumentUpload } from '@cio/utils/validation/public-api';
import * as z from 'zod';

const VIDEO_MIME_TYPES: Record<string, TPublicApiCreateAsset['mimeType']> = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo',
  '.mkv': 'video/x-matroska'
};

const DOCUMENT_MIME_TYPES: Record<string, TPublicApiCreateDocumentUpload['mimeType']> = {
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

export const ZUploadScormPackageToolInput = z.object({
  filePath: z.string().min(1).describe('Absolute local path to the SCORM package .zip file to upload.'),
  title: z.string().min(1).max(256).optional().describe('Library title. Default: the file name without .zip.'),
  assetId: z
    .string()
    .uuid()
    .optional()
    .describe('Add the ZIP as a new version of this existing package instead of creating a new package.')
});

export const ZUploadDocumentToolInput = z.object({
  filePath: z.string().min(1).describe('Absolute local path to the document to upload.')
});

export function registerMediaUploadTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'upload_video',
    'Upload a local video file (mp4, mov, avi, mkv) to the ClassroomIO media library and start processing it: thumbnails and adaptive-bitrate encoding (plus a transcript when automatic transcription is on and the account has enough minutes). Returns its assetId. To show it in a lesson, attach it with create_lesson or update_lesson as { "type": "upload", "assetId": "..." } in videos[].',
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
      const processing = await apiClient.completeAssetUpload(assetId).catch((error: unknown) => {
        if (error instanceof ClassroomIoApiError && error.code === 'MEDIA_PROCESSING_NOT_QUEUED') return null;

        const reason = error instanceof Error ? error.message : String(error);

        throw new Error(
          `The file was uploaded as assetId ${assetId}, but its processing could not be started: ${reason}. Do not upload it again: call complete_video_upload with this assetId.`
        );
      });

      if (!processing) {
        return jsonContent({
          assetId,
          fileName,
          mimeType,
          byteSize,
          status: 'processing',
          hlsStatus: 'pending',
          processingQueued: false,
          message:
            'The file was uploaded, but its processing could not be queued yet. Call complete_video_upload with this assetId instead of uploading it again.'
        });
      }

      return jsonContent({
        assetId,
        fileName,
        mimeType,
        byteSize,
        status: processing.status,
        hlsStatus: processing.hlsStatus
      });
    }
  );

  server.tool(
    'upload_scorm_package',
    'Upload a local SCORM .zip to the ClassroomIO library and start processing it; returns assetId, versionId and jobId. Poll get_scorm_package until the version is ready, then attach it with attach_course_activity_package or create courses with create_courses_from_scorm_packages. Pass assetId to upload a new version of an existing package, then make it current with set_scorm_package_current_version.',
    ZUploadScormPackageToolInput.shape as unknown as ZodRawShapeCompat,
    async (args) => {
      const { filePath, title, assetId } = ZUploadScormPackageToolInput.parse(args);
      const fileName = fileNameFromPath(filePath);
      const fileSize = (await stat(filePath)).size;
      const reserved = assetId
        ? await apiClient.createScormPackageVersion(assetId, { fileSize })
        : await apiClient.createScormPackageUpload({ fileName, fileSize, ...(title ? { title } : {}) });
      const packageId = 'asset' in reserved ? reserved.asset.id : assetId!;

      if (!reserved.uploadUrl)
        return jsonContent({ assetId: packageId, versionId: reserved.version.id, unchanged: true });

      await apiClient.putToPresignedUrl(reserved.uploadUrl, createReadStream(filePath), 'application/zip', fileSize);
      const processed = (await apiClient.processScormPackageVersion(packageId, reserved.version.id)) as {
        jobId: string;
      };

      return jsonContent({ assetId: packageId, versionId: reserved.version.id, jobId: processed.jobId, fileSize });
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
      const { assetId, uploadUrl } = await apiClient.createDocumentUpload({ fileName, mimeType, byteSize });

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

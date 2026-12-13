import {
  ZCourseDocumentPresignUrlUpload,
  ZCourseDownloadPresignedUrl,
  ZCoursePresignUrlUpload
} from '@cio/utils/validation/course';
import { describeRoute, validator } from 'hono-openapi';
import {
  generateDocumentDownloadPresignedUrls,
  generateTypedDocumentUploadPresignedUrl,
  generateVideoDownloadPresignedUrls,
  generateTypedVideoUploadPresignedUrl
} from '@cio/core/utils/s3';

import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { findUnauthorizedDownloadKeys, resolveUploadOrganizationId } from '@api/middlewares/presign-auth';
import { generateFileKey } from '@cio/core/utils/upload';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { MAX_DOCUMENT_SIZE, MAX_FILE_SIZE } from '@api/constants/upload';
import type { Context } from 'hono';
import { isFileTypeAllowed, normalizeAcceptedFileTypes } from '@cio/utils/file-upload';

const PresignForbiddenResponse = {
  description: 'One or more requested keys belong to an organization the caller is not a member of'
};

async function rejectUnauthorizedKeys(c: Context, keys: string[]) {
  const unauthorizedKeys = await findUnauthorizedDownloadKeys(c, keys);
  if (unauthorizedKeys.length === 0) return null;

  return c.json(
    {
      success: false,
      error: 'One or more requested keys do not belong to this organization',
      code: ErrorCodes.FORBIDDEN
    },
    403
  );
}

/**
 * Rejects a declared `fileSize` over the limit. The size and content type are signed into the presigned PUT, so
 * storage refuses an upload that differs from what was checked here.
 */
function assertPresignFileSizeWithinLimit(fileSize: number, maxBytes: number): void {
  if (fileSize > maxBytes) {
    throw new AppError(`File size exceeds maximum of ${maxBytes / 1024 / 1024}MB`, 'FILE_TOO_LARGE', 413);
  }
}

// Response schemas for OpenAPI documentation
const PresignUploadResponse = {
  type: 'object' as const,
  properties: {
    success: { type: 'boolean' as const },
    url: { type: 'string' as const },
    fileKey: { type: 'string' as const },
    message: { type: 'string' as const }
  },
  required: ['success', 'url', 'fileKey', 'message']
};

const PresignDownloadResponse = {
  type: 'object' as const,
  properties: {
    success: { type: 'boolean' as const },
    urls: {
      type: 'object' as const,
      additionalProperties: { type: 'string' as const }
    },
    message: { type: 'string' as const }
  },
  required: ['success', 'urls', 'message']
};

export const presignRouter = new Hono()
  .post(
    '/video/upload',
    authMiddleware,
    describeRoute({
      description: 'Generate a pre-signed URL for video upload',
      responses: {
        200: {
          description: 'Pre-signed URL generated successfully',
          content: {
            'application/json': {
              schema: PresignUploadResponse
            }
          }
        },
        400: {
          description: 'Invalid request body'
        },
        401: {
          description: 'Unauthorized'
        },
        403: PresignForbiddenResponse
      },
      tags: ['Presign']
    }),
    validator('json', ZCoursePresignUrlUpload),
    async (c) => {
      const body = c.req.valid('json');

      const { fileName, fileType, fileSize } = body;

      assertPresignFileSizeWithinLimit(fileSize, MAX_FILE_SIZE);

      const fileKey = generateFileKey(fileName, resolveUploadOrganizationId(c));

      const presignedUrl = await generateTypedVideoUploadPresignedUrl(fileKey, fileType, fileSize);

      return c.json({
        success: true,
        url: presignedUrl,
        fileKey,
        message: 'Pre-signed URL generated successfully'
      });
    }
  )
  .post(
    '/document/upload',
    authMiddleware,
    describeRoute({
      description: 'Generate a pre-signed URL for document upload',
      responses: {
        200: {
          description: 'Document pre-signed URL generated successfully',
          content: {
            'application/json': {
              schema: PresignUploadResponse
            }
          }
        },
        400: {
          description: 'Invalid request body'
        },
        401: {
          description: 'Unauthorized'
        },
        403: PresignForbiddenResponse
      },
      tags: ['Presign']
    }),
    validator('json', ZCourseDocumentPresignUrlUpload),
    async (c) => {
      const body = c.req.valid('json');

      const { fileName, fileType, fileSize, acceptedTypes } = body;
      const normalizedAcceptedTypes = normalizeAcceptedFileTypes(acceptedTypes);

      if (!isFileTypeAllowed({ name: fileName, type: fileType }, normalizedAcceptedTypes)) {
        return c.json(
          {
            success: false,
            error: 'File type is not allowed',
            code: ErrorCodes.FILE_TYPE_NOT_ALLOWED
          },
          400
        );
      }

      assertPresignFileSizeWithinLimit(fileSize, MAX_DOCUMENT_SIZE);

      const fileKey = generateFileKey(fileName, resolveUploadOrganizationId(c));

      const signedContentType = fileType || 'application/octet-stream';
      const presignedUrl = await generateTypedDocumentUploadPresignedUrl(fileKey, signedContentType, fileSize);

      return c.json({
        success: true,
        url: presignedUrl,
        fileKey,
        message: 'Document pre-signed URL generated successfully'
      });
    }
  )
  .post(
    '/video/download',
    authMiddleware,
    describeRoute({
      description: 'Generate pre-signed URLs for video download',
      responses: {
        200: {
          description: 'Video URLs retrieved successfully',
          content: {
            'application/json': {
              schema: PresignDownloadResponse
            }
          }
        },
        400: {
          description: 'Invalid request body'
        },
        401: {
          description: 'Unauthorized'
        },
        403: PresignForbiddenResponse
      },
      tags: ['Presign']
    }),
    validator('json', ZCourseDownloadPresignedUrl),
    async (c) => {
      const body = c.req.valid('json');

      const { keys } = body;

      const forbidden = await rejectUnauthorizedKeys(c, keys);
      if (forbidden) return forbidden;

      const signedUrls = await generateVideoDownloadPresignedUrls(keys);

      return c.json({
        success: true,
        urls: signedUrls,
        message: 'Video URLs retrieved successfully'
      });
    }
  )
  .post(
    '/document/download',
    authMiddleware,
    describeRoute({
      description: 'Generate pre-signed URLs for document download',
      responses: {
        200: {
          description: 'Document URLs retrieved successfully',
          content: {
            'application/json': {
              schema: PresignDownloadResponse
            }
          }
        },
        400: {
          description: 'Invalid request body'
        },
        401: {
          description: 'Unauthorized'
        },
        403: PresignForbiddenResponse
      },
      tags: ['Presign']
    }),
    validator('json', ZCourseDownloadPresignedUrl),
    async (c) => {
      const body = c.req.valid('json');

      const { keys } = body;

      const forbidden = await rejectUnauthorizedKeys(c, keys);
      if (forbidden) return forbidden;

      const signedUrls = await generateDocumentDownloadPresignedUrls(keys);

      return c.json({
        success: true,
        urls: signedUrls,
        message: 'Document URLs retrieved successfully'
      });
    }
  );

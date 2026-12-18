import {
  ZPublicApiCertificateIdParam,
  ZPublicApiCertificateMetadata,
  ZPublicApiCourseCertificateMemberParam,
  ZPublicApiCourseParam,
  ZPublicApiDownloadCourseCertificateQuery,
  ZPublicApiListCourseCertificatesQuery,
  ZPublicApiPaginationQuery,
  ZPublicApiRevokeCertificate,
  ZPublicApiUpdateCourseCertificate,
  ZPublicApiVerifyCodeParam
} from '@cio/utils/validation/public-api';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';

const READ_ONLY: ToolAnnotations = { readOnlyHint: true, destructiveHint: false };
const WRITE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: true };
const DESTRUCTIVE: ToolAnnotations = { readOnlyHint: false, destructiveHint: true };

const COURSE_MEMBER_RULE =
  'the API key creator must be a course member (directly or through a program) or an org admin';
const COURSE_TEAM_RULE = 'the API key creator must be a course tutor/admin or an org admin';

export const ZGetCourseCertificateToolInput = ZPublicApiCourseParam;

export const ZUpdateCourseCertificateToolInput = ZPublicApiUpdateCourseCertificate.safeExtend({
  courseId: ZPublicApiCourseParam.shape.courseId
});

export const ZListCourseCertificatesToolInput = ZPublicApiListCourseCertificatesQuery.extend({
  courseId: ZPublicApiCourseParam.shape.courseId
});

export const ZListCourseCertificateRequestsToolInput = ZPublicApiPaginationQuery.extend({
  courseId: ZPublicApiCourseParam.shape.courseId
});

export const ZDownloadCourseCertificateToolInput = ZPublicApiCourseCertificateMemberParam.extend(
  ZPublicApiDownloadCourseCertificateQuery.shape
);

export const ZVerifyCertificateToolInput = ZPublicApiVerifyCodeParam;

export const ZGetCertificateDetailsToolInput = ZPublicApiCertificateIdParam;

export const ZRevokeCertificateToolInput = ZPublicApiCertificateIdParam.extend(ZPublicApiRevokeCertificate.shape);

export const ZReinstateCertificateToolInput = ZPublicApiCertificateIdParam;

export const ZUpdateCertificateMetadataToolInput = ZPublicApiCertificateIdParam.extend(
  ZPublicApiCertificateMetadata.shape
);

const getCourseCertificateShape = ZGetCourseCertificateToolInput.shape as unknown as ZodRawShapeCompat;
const updateCourseCertificateShape = ZUpdateCourseCertificateToolInput.shape as unknown as ZodRawShapeCompat;
const listCourseCertificatesShape = ZListCourseCertificatesToolInput.shape as unknown as ZodRawShapeCompat;
const listCourseCertificateRequestsShape =
  ZListCourseCertificateRequestsToolInput.shape as unknown as ZodRawShapeCompat;
const downloadCourseCertificateShape = ZDownloadCourseCertificateToolInput.shape as unknown as ZodRawShapeCompat;
const verifyCertificateShape = ZVerifyCertificateToolInput.shape as unknown as ZodRawShapeCompat;
const getCertificateDetailsShape = ZGetCertificateDetailsToolInput.shape as unknown as ZodRawShapeCompat;
const revokeCertificateShape = ZRevokeCertificateToolInput.shape as unknown as ZodRawShapeCompat;
const reinstateCertificateShape = ZReinstateCertificateToolInput.shape as unknown as ZodRawShapeCompat;
const updateCertificateMetadataShape = ZUpdateCertificateMetadataToolInput.shape as unknown as ZodRawShapeCompat;

export function registerCourseCertificateTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'get_course_certificate',
    `Get a course's certificate settings and design, with defaults filled in where nothing is stored; ${COURSE_MEMBER_RULE}.`,
    getCourseCertificateShape,
    READ_ONLY,
    async (args) => {
      const { courseId } = ZGetCourseCertificateToolInput.parse(args);
      const result = await apiClient.getCourseCertificate(courseId);
      return jsonContent(result);
    }
  );

  server.tool(
    'update_course_certificate',
    `Partially update a course's certificate settings and design; ${COURSE_TEAM_RULE}. design is replaced whole, so read it with get_course_certificate first; on the Basic (free) plan this fails with 403 UPGRADE_REQUIRED.`,
    updateCourseCertificateShape,
    WRITE,
    async (args) => {
      const { courseId, ...payload } = ZUpdateCourseCertificateToolInput.parse(args);
      const result = await apiClient.updateCourseCertificate(courseId, payload);
      return jsonContent(result);
    }
  );

  server.tool(
    'list_course_certificates',
    `List the students who earned a course's certificate, with when they earned it and when its email was sent; ${COURSE_TEAM_RULE}. Compliance cycle and recertification history is not included.`,
    listCourseCertificatesShape,
    READ_ONLY,
    async (args) => {
      const { courseId, ...query } = ZListCourseCertificatesToolInput.parse(args);
      const result = await apiClient.listCourseCertificates(courseId, query);
      return jsonContent(result);
    }
  );

  server.tool(
    'list_course_certificate_requests',
    `List the students who asked for a course's certificate while it was unavailable, newest first; ${COURSE_TEAM_RULE}. reason is PLAN when the organization was on the Free plan and DISABLED when the course had certificates turned off.`,
    listCourseCertificateRequestsShape,
    READ_ONLY,
    async (args) => {
      const { courseId, ...query } = ZListCourseCertificateRequestsToolInput.parse(args);
      const result = await apiClient.listCourseCertificateRequests(courseId, query);
      return jsonContent(result);
    }
  );

  server.tool(
    'download_course_certificate',
    `Download the certificate a student earned as a PDF or PNG, rendered with the course's current design; ${COURSE_TEAM_RULE}. Get memberId from list_course_certificates.`,
    downloadCourseCertificateShape,
    READ_ONLY,
    async (args) => {
      const { courseId, memberId, format } = ZDownloadCourseCertificateToolInput.parse(args);
      const file = await apiClient.downloadCourseCertificate(courseId, memberId, format);

      if (format === 'png') {
        return { content: [{ type: 'image' as const, data: file.base64, mimeType: file.mimeType }] };
      }

      return {
        content: [
          {
            type: 'resource' as const,
            resource: {
              uri: `classroomio://courses/${courseId}/certificates/${memberId}.pdf`,
              mimeType: file.mimeType,
              blob: file.base64
            }
          }
        ]
      };
    }
  );

  server.tool(
    'verify_certificate',
    "Verify a certificate in the API key's organization by its printed code (XXXX-XXXX, case and hyphens ignored) and return its public view: type (course or learning_path), status, recipient, title, organization, dates and custom fields. A code outside 1 to 20 characters is rejected before the request; any other malformed, unknown or other-organization code fails with 404.",
    verifyCertificateShape,
    READ_ONLY,
    async (args) => {
      const { code } = ZVerifyCertificateToolInput.parse(args);
      const result = await apiClient.verifyCertificate(code);
      return jsonContent(result);
    }
  );

  server.tool(
    'get_course_certificate_details',
    `Get full details of an issued certificate including profile, verify code, status, metadata, expiration and its revoke/reinstate history (events, newest first); ${COURSE_TEAM_RULE}.`,
    getCertificateDetailsShape,
    READ_ONLY,
    async (args) => {
      const { courseId, certificateId } = ZGetCertificateDetailsToolInput.parse(args);
      const result = await apiClient.getCertificateDetails(courseId, certificateId);
      return jsonContent(result);
    }
  );

  server.tool(
    'revoke_course_certificate',
    `Revoke an issued certificate with a required reason and an optional internal note; ${COURSE_TEAM_RULE}. The API key creator is recorded as the person who revoked it.`,
    revokeCertificateShape,
    DESTRUCTIVE,
    async (args) => {
      const { courseId, certificateId, ...payload } = ZRevokeCertificateToolInput.parse(args);
      const result = await apiClient.revokeCertificate(courseId, certificateId, payload);
      return jsonContent(result);
    }
  );

  server.tool(
    'reinstate_course_certificate',
    `Reinstate a previously revoked certificate, clearing the revocation fields; ${COURSE_TEAM_RULE}. The API key creator is recorded in the certificate's history, which keeps the earlier revocation.`,
    reinstateCertificateShape,
    WRITE,
    async (args) => {
      const { courseId, certificateId } = ZReinstateCertificateToolInput.parse(args);
      const result = await apiClient.reinstateCertificate(courseId, certificateId);
      return jsonContent(result);
    }
  );

  server.tool(
    'update_certificate_metadata',
    `Update metadata (max 5 keys, ~40-char key, 500-char value) for an issued certificate; ${COURSE_TEAM_RULE}.`,
    updateCertificateMetadataShape,
    WRITE,
    async (args) => {
      const { courseId, certificateId, ...payload } = ZUpdateCertificateMetadataToolInput.parse(args);
      const result = await apiClient.updateCertificateMetadata(courseId, certificateId, payload);
      return jsonContent(result);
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

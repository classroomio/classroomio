import { z } from 'zod';

import { LEARNING_PATH_BULK_SYNC_MAX, ZLandingPage } from '@cio/utils/validation/learning-path';
import { ZHeroVideoInput } from '@cio/utils/validation/media';
import {
  ZPublicApiCertificateMetadata,
  ZPublicApiLearningPathCertificateIdParam,
  ZPublicApiRevokeCertificate,
  ZPublicApiAddLearningPathCourses,
  ZPublicApiAddLearningPathMembers,
  ZPublicApiAvailablePathCoursesQuery,
  ZPublicApiCreateLearningPath,
  ZPublicApiDownloadLearningPathCertificateQuery,
  ZPublicApiLearningPathBulkEnrollmentParam,
  ZPublicApiLearningPathBulkEnrollmentQuery,
  ZPublicApiLearningPathCourseParam,
  ZPublicApiLearningPathId,
  ZPublicApiLearningPathMemberParam,
  ZPublicApiLearningPathParam,
  ZPublicApiLearningPathsQuery,
  ZPublicApiListLearningPathCertificatesQuery,
  ZPublicApiPathMembersQuery,
  ZPublicApiReorderPathCourses,
  ZPublicApiSetLearningPathInviteLinkRevoked,
  ZPublicApiUpdateLearningPath,
  ZPublicApiUpdateLearningPathMemberRole
} from '@cio/utils/validation/public-api';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';

import { DESTRUCTIVE, READ_ONLY, WRITE, WRITE_IDEMPOTENT, jsonContent, withNotes } from './tool-text';

const PATH_TEAM_RULE = 'The API key creator must be a tutor on the path or an org admin, otherwise 403.';
const PATH_MEMBER_RULE = 'The API key creator must be a member of the path or an org admin, otherwise 403.';
const ADMIN_ONLY_RULE = 'The API key creator must be an org admin, otherwise 403.';
const LIST_SCOPE_RULE = 'Org admins see every path; tutors see only the paths they are a tutor on.';
const PATH_TEAM_TUTOR_RULE =
  'The API key creator must be a tutor on the path or an org admin, and any change to a tutor needs an org admin; otherwise 403.';

export const ZListOrgLearningPathsToolInput = ZPublicApiLearningPathsQuery;
export const ZGetLearningPathToolInput = ZPublicApiLearningPathParam;
export const ZCreateLearningPathToolInput = ZPublicApiCreateLearningPath;
export const ZUpdateLearningPathToolInput = ZPublicApiUpdateLearningPath.safeExtend({
  pathId: ZPublicApiLearningPathId
});
export const ZDeleteLearningPathToolInput = ZPublicApiLearningPathParam;
export const ZUpdateLearningPathLandingPageToolInput = z.object({
  landingPage: ZLandingPage.optional(),
  heroVideo: ZHeroVideoInput.optional(),
  pathId: ZPublicApiLearningPathId
});
export const ZListLearningPathAvailableCoursesToolInput = ZPublicApiAvailablePathCoursesQuery.extend({
  pathId: ZPublicApiLearningPathId
});
export const ZAddLearningPathCoursesToolInput = ZPublicApiAddLearningPathCourses.extend({
  pathId: ZPublicApiLearningPathId
});
export const ZReorderLearningPathCoursesToolInput = ZPublicApiReorderPathCourses.extend({
  pathId: ZPublicApiLearningPathId
});
export const ZRemoveLearningPathCourseToolInput = ZPublicApiLearningPathCourseParam;
export const ZListLearningPathMembersToolInput = ZPublicApiPathMembersQuery.extend({
  pathId: ZPublicApiLearningPathId
});
export const ZGetLearningPathMemberToolInput = ZPublicApiLearningPathMemberParam;
export const ZAddLearningPathMembersToolInput = ZPublicApiAddLearningPathMembers.extend({
  pathId: ZPublicApiLearningPathId,
  members: withNotes(ZPublicApiAddLearningPathMembers.shape.members, [
    `Adding more than ${LEARNING_PATH_BULK_SYNC_MAX} people returns mode "queued" with a jobId; poll get_learning_path_bulk_enrollment_status with it.`,
    'Give tutors by profileId, not email; adding a tutor needs an org admin.'
  ])
});
export const ZGetLearningPathBulkEnrollmentStatusToolInput = ZPublicApiLearningPathBulkEnrollmentParam.extend(
  ZPublicApiLearningPathBulkEnrollmentQuery.shape
);
export const ZUpdateLearningPathMemberRoleToolInput = ZPublicApiLearningPathMemberParam.extend(
  ZPublicApiUpdateLearningPathMemberRole.shape
);
export const ZRemoveLearningPathMemberToolInput = ZPublicApiLearningPathMemberParam.extend({
  memberId: withNotes(ZPublicApiLearningPathMemberParam.shape.memberId, [
    'Removing revokes the course access only this path granted; direct enrollments, progress and issued certificates stay.'
  ])
});
export const ZLearningPathInviteLinkToolInput = ZPublicApiLearningPathParam;
export const ZSetLearningPathInviteLinkRevokedToolInput = ZPublicApiSetLearningPathInviteLinkRevoked.extend({
  pathId: ZPublicApiLearningPathId
});
export const ZGetLearningPathAnalyticsToolInput = ZPublicApiLearningPathParam;
export const ZListLearningPathCertificatesToolInput = ZPublicApiListLearningPathCertificatesQuery.extend({
  pathId: ZPublicApiLearningPathId
});
export const ZGetLearningPathCertificateDetailsToolInput = ZPublicApiLearningPathCertificateIdParam;
export const ZRevokeLearningPathCertificateToolInput = ZPublicApiLearningPathCertificateIdParam.extend(
  ZPublicApiRevokeCertificate.shape
);
export const ZReinstateLearningPathCertificateToolInput = ZPublicApiLearningPathCertificateIdParam;
export const ZUpdateLearningPathCertificateMetadataToolInput = ZPublicApiLearningPathCertificateIdParam.extend(
  ZPublicApiCertificateMetadata.shape
);
export const ZDownloadLearningPathCertificateToolInput = ZPublicApiLearningPathMemberParam.extend(
  ZPublicApiDownloadLearningPathCertificateQuery.shape
);

function toolShape(schema: z.ZodObject): ZodRawShapeCompat {
  return schema.shape as unknown as ZodRawShapeCompat;
}

/**
 * Registers the learning path tools. Every tool calls `/public-api/v1/learning-paths`, and every description states
 * who the API key creator must be.
 */
export function registerLearningPathTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  const registerJsonTool = (
    name: string,
    description: string,
    schema: z.ZodObject,
    annotations: ToolAnnotations,
    handler: (args: Record<string, unknown>) => Promise<unknown>
  ) => {
    server.tool(name, description, toolShape(schema), annotations, async (args) => {
      const result = await handler(args);

      return jsonContent(result);
    });
  };

  registerJsonTool(
    'list_org_learning_paths',
    `List the organization's learning paths, paged, with filters for status, enrollment and completion. ${LIST_SCOPE_RULE}`,
    ZListOrgLearningPathsToolInput,
    READ_ONLY,
    async (args) => apiClient.listOrgLearningPaths(ZListOrgLearningPathsToolInput.parse(args))
  );

  registerJsonTool(
    'get_learning_path',
    `Inspect a learning path: its settings, ordered course IDs and curriculum, and student and certificate counts. Org admins and the path's tutors see every course with its isPublished flag; a student member sees only the published courses, which are the ones that count toward their path, and gets a 404 while the path itself is unpublished. ${PATH_MEMBER_RULE}`,
    ZGetLearningPathToolInput,
    READ_ONLY,
    async (args) => {
      const { pathId } = ZGetLearningPathToolInput.parse(args);

      return apiClient.getLearningPath(pathId);
    }
  );

  registerJsonTool(
    'create_learning_path',
    `Create an unpublished learning path with a name, description and optional cost; add courses with add_learning_path_courses and publish with update_learning_path. ${ADMIN_ONLY_RULE}`,
    ZCreateLearningPathToolInput,
    WRITE,
    async (args) => apiClient.createLearningPath(ZCreateLearningPathToolInput.parse(args))
  );

  registerJsonTool(
    'update_learning_path',
    `Update a learning path's name, description, slug, price, unlock and enrollment settings, welcome email, certificate, cover image, publish state or privacy. A private path (isPrivate true) is hidden from the landing page, catalog and Explore and has no public page, whether or not it is published, and students cannot enroll themselves: they join only through an invite link or when staff add them (for example with add_learning_path_members). Publishing an unpublished path also publishes the courses in it that you teach or administer, when this connection also has course:write; get_learning_path shows each course's isPublished. A course stays unpublished when the connection lacks course:write, when you do not teach or administer it, or when it cannot go live (a template, a compliance course without a deadline, a paid course without a payment link); fix that, then publish it with publish_course. Path publishing skips the go-live readiness check that publish_course runs (for example the landing page, banner and lesson content), so run publish_course on each course first when you want that check. Setting isPublished true on a path that is already published leaves its courses as they are. ${PATH_TEAM_RULE}`,
    ZUpdateLearningPathToolInput,
    WRITE_IDEMPOTENT,
    async (args) => {
      const { pathId, ...payload } = ZUpdateLearningPathToolInput.parse(args);

      return apiClient.updateLearningPath(pathId, payload);
    }
  );

  registerJsonTool(
    'update_learning_path_landing_page',
    `Update the public landing page of a learning path: headline copy, overview, requirements, goals, skills, instructors, reviews, FAQs, pricing, and rating display. landingPage replaces the stored page whole, keeping the current hero video when it leaves heroVideo out. To set the hero video pass heroVideo: { url } for a YouTube, Vimeo or other video link, { assetId } for a video in the media library, or null to remove it. Send at least one of landingPage and heroVideo. ${PATH_TEAM_RULE}`,
    ZUpdateLearningPathLandingPageToolInput,
    WRITE_IDEMPOTENT,
    async (args) => {
      const { pathId, ...payload } = ZUpdateLearningPathLandingPageToolInput.parse(args);

      return apiClient.updateLearningPathLandingPage(pathId, payload);
    }
  );

  registerJsonTool(
    'delete_learning_path',
    `Delete a learning path and revoke the course access it granted; progress and other enrollments stay. ${ADMIN_ONLY_RULE}`,
    ZDeleteLearningPathToolInput,
    DESTRUCTIVE,
    async (args) => {
      const { pathId } = ZDeleteLearningPathToolInput.parse(args);

      return apiClient.deleteLearningPath(pathId);
    }
  );

  registerJsonTool(
    'list_learning_path_available_courses',
    `List the organization's active courses a learning path can still add, to pick course IDs for add_learning_path_courses. Skip PUBLIC-type courses: the path add rejects them. ${PATH_TEAM_RULE}`,
    ZListLearningPathAvailableCoursesToolInput,
    READ_ONLY,
    async (args) => {
      const { pathId, ...query } = ZListLearningPathAvailableCoursesToolInput.parse(args);

      return apiClient.listLearningPathAvailableCourses(pathId, query);
    }
  );

  registerJsonTool(
    'add_learning_path_courses',
    `Add courses to the end of a learning path by course ID; STUDENT members of the path are granted the added courses. ${PATH_TEAM_RULE}`,
    ZAddLearningPathCoursesToolInput,
    WRITE,
    async (args) => {
      const { pathId, ...payload } = ZAddLearningPathCoursesToolInput.parse(args);

      return apiClient.addLearningPathCourses(pathId, payload);
    }
  );

  registerJsonTool(
    'reorder_learning_path_courses',
    `Reorder the courses in a learning path by passing the full ordered list of course IDs. Use get_learning_path first to see the current order. ${PATH_TEAM_RULE}`,
    ZReorderLearningPathCoursesToolInput,
    WRITE_IDEMPOTENT,
    async (args) => {
      const { pathId, ...payload } = ZReorderLearningPathCoursesToolInput.parse(args);

      return apiClient.reorderLearningPathCourses(pathId, payload);
    }
  );

  registerJsonTool(
    'remove_learning_path_course',
    `Remove a course from a learning path by course ID; members keep their course access and progress, only the path link is removed. ${PATH_TEAM_RULE}`,
    ZRemoveLearningPathCourseToolInput,
    DESTRUCTIVE,
    async (args) => {
      const { pathId, courseId } = ZRemoveLearningPathCourseToolInput.parse(args);

      return apiClient.removeLearningPathCourse(pathId, courseId);
    }
  );

  registerJsonTool(
    'list_learning_path_members',
    `List the active students and tutors of a learning path with their progress, paged. ${PATH_TEAM_RULE}`,
    ZListLearningPathMembersToolInput,
    READ_ONLY,
    async (args) => {
      const { pathId, ...query } = ZListLearningPathMembersToolInput.parse(args);

      return apiClient.listLearningPathMembers(pathId, query);
    }
  );

  registerJsonTool(
    'get_learning_path_member',
    `Get one learning path member with their progress in each published course of the path; memberId comes from list_learning_path_members. ${PATH_TEAM_RULE}`,
    ZGetLearningPathMemberToolInput,
    READ_ONLY,
    async (args) => {
      const { pathId, memberId } = ZGetLearningPathMemberToolInput.parse(args);

      return apiClient.getLearningPathMember(pathId, memberId);
    }
  );

  registerJsonTool(
    'add_learning_path_members',
    `Enroll students or tutors in a learning path by profile ID or email; emails without an account get an invite, and students get the path's courses. ${PATH_TEAM_RULE}`,
    ZAddLearningPathMembersToolInput,
    WRITE,
    async (args) => {
      const { pathId, ...payload } = ZAddLearningPathMembersToolInput.parse(args);

      return apiClient.addLearningPathMembers(pathId, payload);
    }
  );

  registerJsonTool(
    'get_learning_path_bulk_enrollment_status',
    `Check a queued learning path member add by the jobId add_learning_path_members returned; wait nextPollMs between polls. ${PATH_TEAM_RULE}`,
    ZGetLearningPathBulkEnrollmentStatusToolInput,
    READ_ONLY,
    async (args) => {
      const { pathId, jobId, pollCount } = ZGetLearningPathBulkEnrollmentStatusToolInput.parse(args);

      return apiClient.getLearningPathBulkEnrollmentStatus(pathId, jobId, pollCount);
    }
  );

  registerJsonTool(
    'update_learning_path_member_role',
    `Switch a learning path member between student (3) and tutor (2). ${PATH_TEAM_TUTOR_RULE}`,
    ZUpdateLearningPathMemberRoleToolInput,
    WRITE_IDEMPOTENT,
    async (args) => {
      const { pathId, memberId, roleId } = ZUpdateLearningPathMemberRoleToolInput.parse(args);

      return apiClient.updateLearningPathMemberRole(pathId, memberId, { roleId });
    }
  );

  registerJsonTool(
    'remove_learning_path_member',
    `Remove a member from a learning path by memberId, revoking the course access only the path granted. ${PATH_TEAM_TUTOR_RULE}`,
    ZRemoveLearningPathMemberToolInput,
    DESTRUCTIVE,
    async (args) => {
      const { pathId, memberId } = ZRemoveLearningPathMemberToolInput.parse(args);

      return apiClient.removeLearningPathMember(pathId, memberId);
    }
  );

  registerJsonTool(
    'get_learning_path_invite_link',
    `Get a learning path's shareable student join link, or null if none was created yet. ${PATH_TEAM_RULE}`,
    ZLearningPathInviteLinkToolInput,
    READ_ONLY,
    async (args) => {
      const { pathId } = ZLearningPathInviteLinkToolInput.parse(args);

      return apiClient.getLearningPathInviteLink(pathId);
    }
  );

  registerJsonTool(
    'create_learning_path_invite_link',
    `Get a learning path's shareable student join link, creating it on the first call; repeat calls return the same link. ${PATH_TEAM_RULE}`,
    ZLearningPathInviteLinkToolInput,
    WRITE_IDEMPOTENT,
    async (args) => {
      const { pathId } = ZLearningPathInviteLinkToolInput.parse(args);

      return apiClient.createLearningPathInviteLink(pathId);
    }
  );

  registerJsonTool(
    'set_learning_path_invite_link_revoked',
    `Disable (isRevoked true) or re-enable (false) a learning path's student join link; the URL stays the same. ${PATH_TEAM_RULE}`,
    ZSetLearningPathInviteLinkRevokedToolInput,
    WRITE_IDEMPOTENT,
    async (args) => {
      const { pathId, ...payload } = ZSetLearningPathInviteLinkRevokedToolInput.parse(args);

      return apiClient.setLearningPathInviteLinkRevoked(pathId, payload);
    }
  );

  registerJsonTool(
    'get_learning_path_analytics',
    `Get a learning path's analytics: path completion summary, funnel with drop-off over its published courses in path order, required lessons and exercises students are stuck on, and students; the summary, funnel and stuck counts leave out students whose organization membership is archived, while the students list has every member not removed from the path; needs the analytics:read scope. ${PATH_TEAM_RULE}`,
    ZGetLearningPathAnalyticsToolInput,
    READ_ONLY,
    async (args) => {
      const { pathId } = ZGetLearningPathAnalyticsToolInput.parse(args);

      return apiClient.getLearningPathAnalytics(pathId);
    }
  );

  registerJsonTool(
    'list_learning_path_certificates',
    `List the certificates a learning path issued, newest first, with each recipient, memberId, id, printed certificateId, verify code, status and expiry. Pass a row's id (not its certificateId) as certificateId to the details, revoke, reinstate and metadata tools. ${PATH_TEAM_RULE}`,
    ZListLearningPathCertificatesToolInput,
    READ_ONLY,
    async (args) => {
      const { pathId, ...query } = ZListLearningPathCertificatesToolInput.parse(args);

      return apiClient.listLearningPathCertificates(pathId, query);
    }
  );

  registerJsonTool(
    'get_learning_path_certificate_details',
    `Get full details of an issued path certificate: recipient, verify code and URL, status, dates, metadata and its revoke and reinstate history, newest first. Get the id from list_learning_path_certificates. ${PATH_TEAM_RULE}`,
    ZGetLearningPathCertificateDetailsToolInput,
    READ_ONLY,
    async (args) => {
      const { pathId, certificateId } = ZGetLearningPathCertificateDetailsToolInput.parse(args);

      return apiClient.getLearningPathCertificateDetails(pathId, certificateId);
    }
  );

  registerJsonTool(
    'revoke_learning_path_certificate',
    `Revoke an issued path certificate with a required reason and an optional internal note. The public verify page then shows it as revoked. The API key creator is recorded as who revoked it. ${PATH_TEAM_RULE}`,
    ZRevokeLearningPathCertificateToolInput,
    DESTRUCTIVE,
    async (args) => {
      const { pathId, certificateId, ...payload } = ZRevokeLearningPathCertificateToolInput.parse(args);

      return apiClient.revokeLearningPathCertificate(pathId, certificateId, payload);
    }
  );

  registerJsonTool(
    'reinstate_learning_path_certificate',
    `Reinstate a revoked path certificate. The API key creator is recorded in its history, which keeps the earlier revocation. A certificate that is not revoked returns 400 and stays unchanged. ${PATH_TEAM_RULE}`,
    ZReinstateLearningPathCertificateToolInput,
    WRITE_IDEMPOTENT,
    async (args) => {
      const { pathId, certificateId } = ZReinstateLearningPathCertificateToolInput.parse(args);

      return apiClient.reinstateLearningPathCertificate(pathId, certificateId);
    }
  );

  registerJsonTool(
    'update_learning_path_certificate_metadata',
    `Replace the metadata of an issued path certificate (max 5 keys, 40-character keys, 500-character values). Revoked certificates cannot be edited, and the org needs a plan with certificates. ${PATH_TEAM_RULE}`,
    ZUpdateLearningPathCertificateMetadataToolInput,
    WRITE_IDEMPOTENT,
    async (args) => {
      const { pathId, certificateId, ...payload } = ZUpdateLearningPathCertificateMetadataToolInput.parse(args);

      return apiClient.updateLearningPathCertificateMetadata(pathId, certificateId, payload);
    }
  );

  server.tool(
    'download_learning_path_certificate',
    `Download the certificate a path member earned as a PDF or PNG; get memberId from list_learning_path_certificates. ${PATH_TEAM_RULE}`,
    toolShape(ZDownloadLearningPathCertificateToolInput),
    READ_ONLY,
    async (args) => {
      const { pathId, memberId, format } = ZDownloadLearningPathCertificateToolInput.parse(args);
      const file = await apiClient.downloadLearningPathCertificate(pathId, memberId, format);

      if (format === 'png') {
        return { content: [{ type: 'image' as const, data: file.base64, mimeType: file.mimeType }] };
      }

      return {
        content: [
          {
            type: 'resource' as const,
            resource: {
              uri: `classroomio://learning-paths/${encodeURIComponent(pathId)}/certificates/${memberId}.pdf`,
              mimeType: file.mimeType,
              blob: file.base64
            }
          }
        ]
      };
    }
  );
}

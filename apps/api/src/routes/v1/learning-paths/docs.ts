/** OpenAPI response schemas, tags and authorization wording for these routes, from the shared public contracts. */
import { resolver, type ResolverReturnType } from 'hono-openapi';

import {
  ZPublicApiAddPathMembersResponse,
  ZPublicApiAvailablePathCoursesResponse,
  ZPublicApiLearningPathDetailResponse,
  ZPublicApiLearningPathListResponse,
  ZPublicApiLearningPathEnrollmentRuleResponse,
  ZPublicApiLearningPathEnrollmentRulesResponse,
  ZPublicApiLearningPathResponse,
  ZPublicApiLearningPathTagsResponse,
  ZPublicApiNullablePathInviteLinkResponse,
  ZPublicApiPathAnalyticsResponse,
  ZPublicApiPathBulkEnrollmentStatusResponse,
  ZPublicApiPathCertificatesResponse,
  ZPublicApiPathCourseLinkResponse,
  ZPublicApiPathCourseExercisesResponse,
  ZPublicApiPathCourseLinksResponse,
  ZPublicApiPathCourseResponse,
  ZPublicApiPathInviteLinkResponse,
  ZPublicApiPathMemberDetailResponse,
  ZPublicApiPathMemberResponse,
  ZPublicApiPathMembersResponse,
  ZPublicApiPathReportResponse,
  ZPublicApiReorderPathCoursesResponse
} from '@cio/utils/validation/public-api';

export const LEARNING_PATHS_TAG = 'Learning Paths';
export const LEARNING_PATH_COURSES_TAG = 'Learning Path Courses';
export const LEARNING_PATH_MEMBERS_TAG = 'Learning Path Members';
export const LEARNING_PATH_INVITES_TAG = 'Learning Path Invites';
export const LEARNING_PATH_CERTIFICATES_TAG = 'Learning Path Certificates';

export const PATH_TEAM_RULE = 'the key creator must be a tutor on the path or an org admin';
export const PATH_ADMIN_RULE = 'the key creator must be an org admin';
export const PATH_MEMBER_RULE = 'the key creator must be a member of the path or an org admin';
export const PATH_LIST_RULE =
  'the key creator must be an org admin or tutor; tutors see only paths they are a tutor on';

const TEAM_FORBIDDEN = 'the key creator is not a path tutor or org admin';

const forbidden = (scope: string, actorRule: string) => ({
  description: `Missing the ${scope} scope, or ${actorRule}`
});

export const learningPathForbiddenResponses = {
  list: forbidden('learning_path:read', 'the key creator is not an org admin or tutor'),
  create: forbidden('learning_path:write', 'the key creator is not an org admin'),
  read: forbidden('learning_path:read', 'the key creator is not a member of the path or an org admin'),
  teamRead: forbidden('learning_path:read', TEAM_FORBIDDEN),
  teamWrite: forbidden('learning_path:write', TEAM_FORBIDDEN),
  adminWrite: forbidden('learning_path:write', 'the key creator is not an org admin'),
  update: forbidden('learning_path:write', `${TEAM_FORBIDDEN}, or certificates need a paid plan (UPGRADE_REQUIRED)`),
  addMembers: {
    description:
      'Missing the learning_path:write scope, the key creator is not a path tutor or org admin, a non-admin adds a tutor, or student seats run out (UPGRADE_REQUIRED)'
  },
  memberRole: forbidden('learning_path:write', `${TEAM_FORBIDDEN}, or not an org admin when a tutor is involved`),
  analytics: forbidden('analytics:read', TEAM_FORBIDDEN),
  certificateDownload: forbidden(
    'learning_path:read',
    `${TEAM_FORBIDDEN}, or certificates need a paid plan (UPGRADE_REQUIRED)`
  )
};

export const learningPathNotFoundResponse = { description: 'Learning path not found in this organization' };
export const learningPathReadNotFoundResponse = {
  description:
    'Learning path not found in this organization, or it is unpublished and the key creator is one of its student members'
};
export const pathMemberNotFoundResponse = {
  description: 'Learning path not found, or the member is not an active member of this path'
};

/** Concrete contract: path list rows. */
export const LearningPathsListResponseSchema: ResolverReturnType = resolver(ZPublicApiLearningPathListResponse);

/** Concrete contract: single path row (create, update, delete). */
export const LearningPathResponseSchema: ResolverReturnType = resolver(ZPublicApiLearningPathResponse);

/** Concrete contract: path detail with ordered courses. */
export const LearningPathDetailResponseSchema: ResolverReturnType = resolver(ZPublicApiLearningPathDetailResponse);

/** Concrete contract: paginated path members. */
export const PathMembersResponseSchema: ResolverReturnType = resolver(ZPublicApiPathMembersResponse);

/** Concrete contract: one member row (role change, removal). */
export const PathMemberResponseSchema: ResolverReturnType = resolver(ZPublicApiPathMemberResponse);

/** Concrete contract: a member with per-course progress. */
export const PathMemberDetailResponseSchema: ResolverReturnType = resolver(ZPublicApiPathMemberDetailResponse);

/** Concrete contract: a member add, completed in the request or queued. */
export const AddPathMembersResponseSchema: ResolverReturnType = resolver(ZPublicApiAddPathMembersResponse);

/** Concrete contract: the status of a queued member add. */
export const PathBulkEnrollmentStatusResponseSchema: ResolverReturnType = resolver(
  ZPublicApiPathBulkEnrollmentStatusResponse
);

/** Concrete contract: the path join link. */
export const PathInviteLinkResponseSchema: ResolverReturnType = resolver(ZPublicApiPathInviteLinkResponse);

/** Concrete contract: the path join link, or null before one exists. */
export const NullablePathInviteLinkResponseSchema: ResolverReturnType = resolver(
  ZPublicApiNullablePathInviteLinkResponse
);

/** Concrete contract: path analytics. */
export const PathAnalyticsResponseSchema: ResolverReturnType = resolver(ZPublicApiPathAnalyticsResponse);

/** Concrete contract: courses the path can still add. */
export const AvailablePathCoursesResponseSchema: ResolverReturnType = resolver(ZPublicApiAvailablePathCoursesResponse);

/** Concrete contract: issued path certificates. */
export const PathCertificatesResponseSchema: ResolverReturnType = resolver(ZPublicApiPathCertificatesResponse);

/** Concrete contract: the path-course link rows written by an add. */
export const PathCoursesResponseSchema: ResolverReturnType = resolver(ZPublicApiPathCourseLinksResponse);

/** Concrete contract: a path course's exercises, for picking a required exercise. */
export const PathCourseExercisesResponseSchema: ResolverReturnType = resolver(ZPublicApiPathCourseExercisesResponse);

/** Concrete contract: the path-course link row a removal soft-deletes. */
export const PathCourseResponseSchema: ResolverReturnType = resolver(ZPublicApiPathCourseLinkResponse);

/** Concrete contract: path course reorder acknowledgment. */
export const ReorderPathCoursesResponseSchema: ResolverReturnType = resolver(ZPublicApiReorderPathCoursesResponse);

/** Concrete contract: one course's settings inside a path. */
export const PathCourseSettingsResponseSchema: ResolverReturnType = resolver(ZPublicApiPathCourseResponse);

/** Concrete contract: the path report rows. */
export const PathReportResponseSchema: ResolverReturnType = resolver(ZPublicApiPathReportResponse);

/** Concrete contract: groups enrolled in a path. */
export const PathEnrollmentRulesResponseSchema: ResolverReturnType = resolver(
  ZPublicApiLearningPathEnrollmentRulesResponse
);

/** Concrete contract: one enrolled group. */
export const PathEnrollmentRuleResponseSchema: ResolverReturnType = resolver(
  ZPublicApiLearningPathEnrollmentRuleResponse
);

/** Concrete contract: a path's tags. */
export const PathTagsResponseSchema: ResolverReturnType = resolver(ZPublicApiLearningPathTagsResponse);

/** The binary certificate file. */
export const PathCertificateFileResponse = {
  description: 'The certificate file',
  content: {
    'application/pdf': { schema: { type: 'string' as const, format: 'binary' } },
    'image/png': { schema: { type: 'string' as const, format: 'binary' } }
  }
};

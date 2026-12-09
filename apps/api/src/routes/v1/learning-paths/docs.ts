/** OpenAPI response schemas for these routes, from the shared public contracts. */
import { resolver, type ResolverReturnType } from 'hono-openapi';

import {
  ZPublicApiLearningPathDetailResponse,
  ZPublicApiLearningPathEnrollmentRuleResponse,
  ZPublicApiLearningPathEnrollmentRulesResponse,
  ZPublicApiLearningPathInviteLinkResponse,
  ZPublicApiLearningPathListResponse,
  ZPublicApiLearningPathResponse,
  ZPublicApiLearningPathTagsResponse,
  ZPublicApiNullableLearningPathInviteLinkResponse,
  ZPublicApiPathAnalyticsResponse,
  ZPublicApiPathCourseLinkResponse,
  ZPublicApiPathCourseLinksResponse,
  ZPublicApiPathCourseResponse,
  ZPublicApiPathMemberDetailResponse,
  ZPublicApiPathMembersResponse,
  ZPublicApiPathReportResponse,
  ZPublicApiReorderPathCoursesResponse
} from '@cio/utils/validation/public-api';

/** Concrete contract: path list rows. */
export const LearningPathsListResponseSchema: ResolverReturnType = resolver(ZPublicApiLearningPathListResponse);

/** Concrete contract: single path row (create, update, delete). */
export const LearningPathResponseSchema: ResolverReturnType = resolver(ZPublicApiLearningPathResponse);

/** Concrete contract: path detail with ordered courses. */
export const LearningPathDetailResponseSchema: ResolverReturnType = resolver(ZPublicApiLearningPathDetailResponse);

/** Concrete contract: paginated path members. */
export const PathMembersResponseSchema: ResolverReturnType = resolver(ZPublicApiPathMembersResponse);

/** Concrete contract: the path-course link rows written by an add. */
export const PathCoursesResponseSchema: ResolverReturnType = resolver(ZPublicApiPathCourseLinksResponse);

/** Concrete contract: the path-course link row a removal soft-deletes. */
export const PathCourseResponseSchema: ResolverReturnType = resolver(ZPublicApiPathCourseLinkResponse);

/** Concrete contract: path course reorder acknowledgment. */
export const ReorderPathCoursesResponseSchema: ResolverReturnType = resolver(ZPublicApiReorderPathCoursesResponse);

/** Concrete contract: one course's settings inside a path. */
export const PathCourseSettingsResponseSchema: ResolverReturnType = resolver(ZPublicApiPathCourseResponse);

/** Concrete contract: one member with per-course progress. */
export const PathMemberDetailResponseSchema: ResolverReturnType = resolver(ZPublicApiPathMemberDetailResponse);

/** Concrete contract: path analytics. */
export const PathAnalyticsResponseSchema: ResolverReturnType = resolver(ZPublicApiPathAnalyticsResponse);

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

/** Concrete contract: the path's student join link. */
export const PathInviteLinkResponseSchema: ResolverReturnType = resolver(ZPublicApiLearningPathInviteLinkResponse);

/** Concrete contract: the path's student join link, or null if none was created. */
export const NullablePathInviteLinkResponseSchema: ResolverReturnType = resolver(
  ZPublicApiNullableLearningPathInviteLinkResponse
);

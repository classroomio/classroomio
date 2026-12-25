import { emitOrganizationMemberWebhookEvent } from '@cio/core/services/webhook/emit';
import { invalidateAnalyticsPlan } from '@cio/core/utils/redis/analytics-cache';
import { refreshOrgHasWebhookEndpoints } from '@cio/core/services/webhook/endpoint-cache';
import { AppError, ErrorCodes } from '@api/utils/errors';
export * from './organization/landing-page';
import type { OrgAudienceMember, OrgAudiencePagination, OrgAudienceQuery } from '@api/types/org';
import type {
  TCourseReorder,
  TGetAudienceQuery,
  TGetEarnedCertificates,
  TGetEnrolled,
  TGetOrganizationCoursesQuery,
  TGetRecommendedLearningPaths,
  TOrganizationCourseSort,
  TStudentHomeDestination
} from '@cio/utils/validation/organization';
import type { LmsAvailabilityContext } from '@cio/utils/lms';
import type { TNewOrganizationPlan, TOrganization, TOrganizationPlan } from '@db/types';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import {
  activateOrganizationPlan,
  deactivateSupersededOrganizationPlans,
  cancelOrganizationPlan,
  checkSiteNameExists,
  countOrgAudience,
  countOrganizationAdmins,
  createOrganizationPlan,
  deleteOrganizationAudienceMember,
  deleteOrganizationById,
  deleteOrganizationMember,
  getActiveOrganizationMemberIdByOrgAndProfile,
  getActiveOrganizationPlan,
  getFirstOrganizationWithPlans,
  getLatestOrgInvitesByEmails,
  getOrgIdBySiteName,
  getOrganizationAudience,
  getOrganizationAudienceMember,
  getOrganizationById,
  getOrganizationBySiteName,
  getOrganizationMemberByIdAndOrg,
  getOrganizationMemberIdByOrgAndProfile,
  getOrganizationPlanBySubscriptionId,
  getOrganizationTeam,
  getOrganizationTeamMemberById,
  getOrganizations,
  lockOrganizationForUpdate,
  revokeActiveOrganizationInvitesByEmails,
  setOrganizationStudentHome,
  updateOrganization,
  updateOrganizationPlan
} from '@cio/db/queries/organization';
import {
  countOrgCourses,
  countPublishedCoursesBySiteName,
  getCoursesById,
  getCoursesBySiteNameForSetup,
  getEnrolledCourses,
  getExercisesBySiteName,
  getExploreCourses,
  getLessonsBySiteName,
  getOrgCourses,
  getPublishedCoursesBySiteName,
  reorderOrgCourses as reorderOrgCoursesQuery
} from '@cio/db/queries/course';
import { countCohortsByOrgForProfile } from '@cio/db/queries/cohort';
import { countAssetsByOrg } from '@cio/db/queries/assets';
import { countTagsByOrg, getCourseIdsByTagSlugs, getCourseTagsByCourseIdsForOrganization } from '@cio/db/queries/tag';
import {
  countLearningPathsByOrg,
  countPublicLearningPaths,
  listPublicLearningPaths
} from '@cio/db/queries/learning-path';
import { getEnrolled } from '@cio/db/queries/enrolled';
import { getEarnedCertificates } from '@cio/db/queries/certificates';
import { getAccountPrimary } from '@cio/db/queries/account';
import { getLastLogin, getProfileCourseProgress, getUserExercisesStats } from '@cio/db/queries/student-progress';

import type { OrganizationWithPlans } from '@cio/db/queries/organization/types';
import { canUseBasicAuthSettings, hasPlanFeature, PLAN, PLAN_FEATURE } from '@cio/utils/plans';
import { env } from '@cio/core/config/env';
import { isFreeLandingPageTheme, ROLE } from '@cio/utils/constants';
import { createOrganizationWithOwner } from '@api/services/onboarding';
import { deriveAudienceMemberStatus } from '@api/utils/audience-member-status';
import { getProfileById, getProfileByEmail, revokeUserOAuthGrantsInOrganization } from '@cio/db/queries/auth';
import { invalidateOrgStats } from '@cio/core/utils/redis/org-stats-cache';
import { inviteTeamMembers as inviteTeamMembersSecure, recordOrganizationInviteAudits } from './organization/invite';
import { assertStudentHomeDestination } from './organization/student-home';
import { trustCustomDomainHostname, untrustCustomDomainHostname } from '@cio/db/utils';
import { orgHasCertificatesEnabled } from '@api/utils/plan-features';
import { resolvePublicHeroVideo } from '@api/services/assets/hero-video';
import { ZHeroVideo, type TPublicHeroVideo } from '@cio/utils/validation/media';
import { getLandingHeroVideo } from '@cio/utils/validation/organization';

export { updateTeamMemberRole } from './organization/team-role';

const PUBLIC_ORG_LANDING_PAGE_COURSE_LIMIT = 4;
const ORG_COURSES_PAGE_SIZE = 6;

const PUBLIC_ORG_LANDING_PAGE_LEARNING_PATH_LIMIT = 4;
const ORG_LEARNING_PATHS_PAGE_SIZE = 6;

/**
 * Resolves an org id from its public siteName.
 */
async function resolveOrgIdBySiteNameOrThrow(siteName: string): Promise<string> {
  const orgResult = await getOrgIdBySiteName(siteName);
  const org = orgResult[0];

  if (!org) {
    throw new AppError('Organization not found', ErrorCodes.ORG_NOT_FOUND, 404);
  }

  return org.id;
}

/**
 * Creates a new organization with the current user as owner
 * @param profileId - The profile ID of the user creating the organization
 * @param data - Organization creation data (name, siteName)
 * @returns Created organization, member, and updated organizations list
 */
export async function createOrg(profileId: string, data: { name: string; siteName: string }) {
  try {
    // Reuse existing function from onboarding service
    return await createOrganizationWithOwner(
      profileId,
      {
        orgName: data.name,
        siteName: data.siteName
      },
      'add_org'
    );
  } catch (error) {
    // Re-throw AppError as-is
    if (error instanceof AppError) {
      throw error;
    }
    // Wrap unexpected errors
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to create organization',
      ErrorCodes.ORG_CREATE_FAILED,
      500
    );
  }
}

/**
 * Gets organizations with optional filters
 * @param filters - Filter options (siteName, customDomain, isCustomDomainVerified)
 * @returns Array of organizations with plans
 */
export async function getOrganizationsWithFilters(filters?: {
  siteName?: string;
  customDomain?: string;
  isCustomDomainVerified?: boolean;
}): Promise<OrganizationWithPlans[]> {
  try {
    const organizations = await getOrganizations(filters);
    return organizations;
  } catch (error) {
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch organizations',
      ErrorCodes.ORGANIZATION_NOT_FOUND,
      500
    );
  }
}

/**
 * Gets the first organization with plans - for self-hosted single-org mode
 * @returns First organization or null
 */
export async function getFirstOrgForSelfHosted(): Promise<OrganizationWithPlans | null> {
  try {
    return await getFirstOrganizationWithPlans();
  } catch (error) {
    console.error('getFirstOrgForSelfHosted error:', error);
    return null;
  }
}

/**
 * Gets organization team members (non-students)
 * @param orgId - The organization ID
 * @returns Array of team members
 */
export async function getOrgTeam(orgId: string) {
  try {
    const team = await getOrganizationTeam(orgId);
    return team;
  } catch (error) {
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch organization team',
      ErrorCodes.ORG_TEAM_FETCH_FAILED,
      500
    );
  }
}

/**
 * Gets organization audience (students)
 * @param orgId - The organization ID
 * @returns Audience members with invite status for profile-less rows
 */
export async function getOrgAudience(
  orgId: string,
  query: TGetAudienceQuery & { email?: string }
): Promise<{ items: OrgAudienceMember[]; pagination: OrgAudiencePagination; query: OrgAudienceQuery }> {
  try {
    const audienceResult = await getOrganizationAudience(orgId, query);
    const audience = audienceResult.items;

    const emailsWithoutProfile = audience.filter((m) => !m.profileId && m.email).map((m) => m.email.toLowerCase());

    const invites = await getLatestOrgInvitesByEmails(orgId, emailsWithoutProfile);
    const inviteByEmail = new Map(invites.map((i) => [i.email.toLowerCase(), i]));

    return {
      items: audience.map(
        (member): OrgAudienceMember => ({
          ...member,
          status: deriveAudienceMemberStatus(
            member.profileId,
            member.email ? inviteByEmail.get(member.email.toLowerCase()) : undefined
          )
        })
      ),
      pagination: {
        page: audienceResult.page,
        limit: audienceResult.limit,
        total: audienceResult.total,
        totalPages: audienceResult.totalPages
      },
      query: {
        page: audienceResult.page,
        limit: audienceResult.limit,
        search: query.search,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
        status: query.status,
        inviteStatus: query.inviteStatus,
        enrollment: query.enrollment,
        completion: query.completion,
        certificate: query.certificate,
        lastLoginBefore: query.lastLoginBefore,
        lastActiveBefore: query.lastActiveBefore,
        excludeRecentJoiners: query.excludeRecentJoiners
      }
    };
  } catch (error) {
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch organization audience',
      ErrorCodes.ORG_AUDIENCE_FETCH_FAILED,
      500
    );
  }
}

export async function getOrgAudienceMember(orgId: string, memberId: number): Promise<OrgAudienceMember> {
  try {
    const member = await getOrganizationAudienceMember(orgId, memberId);

    if (!member) {
      throw new AppError('Audience member not found', ErrorCodes.NOT_FOUND, 404);
    }

    if (!member.profileId && member.email) {
      const invites = await getLatestOrgInvitesByEmails(orgId, [member.email.toLowerCase()]);
      const invite = invites[0];

      return {
        ...member,
        status: deriveAudienceMemberStatus(member.profileId, invite)
      };
    }

    return {
      ...member,
      status: deriveAudienceMemberStatus(member.profileId, undefined)
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch audience member',
      ErrorCodes.ORG_AUDIENCE_FETCH_FAILED,
      500
    );
  }
}

/**
 * Removes a student audience member from an organization
 * @param orgId - The organization ID
 * @param memberId - The student member ID to remove
 * @returns Deleted member
 */
export async function removeAudienceMember(orgId: string, memberId: number, removedByProfileId?: string) {
  try {
    const deleted = await deleteOrganizationAudienceMember(orgId, memberId);
    if (!deleted) {
      throw new AppError('Audience member not found', ErrorCodes.ORG_AUDIENCE_REMOVE_FAILED, 404);
    }

    void invalidateOrgStats(orgId).catch(() => {});
    await emitOrganizationMemberWebhookEvent('organization.member.removed', orgId, deleted, removedByProfileId ?? null);

    if (deleted.email && removedByProfileId) {
      const targetEmail = deleted.email.toLowerCase();
      const revoked = await revokeActiveOrganizationInvitesByEmails(orgId, [targetEmail], removedByProfileId);
      await recordOrganizationInviteAudits(
        revoked.map((invite) => ({
          inviteId: invite.id,
          organizationId: orgId,
          eventType: 'REVOKED' as const,
          actorProfileId: removedByProfileId,
          targetEmail,
          ipAddress: null,
          userAgent: null,
          metadata: { reason: 'member_removed' }
        }))
      );
    }

    return deleted;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to remove audience member',
      ErrorCodes.ORG_AUDIENCE_REMOVE_FAILED,
      500
    );
  }
}

/**
 * Gets public courses for an organization (landing page)
 * @param siteName - The organization siteName
 * @returns Array of published courses with lesson counts
 */
export async function getPublicCourses(
  siteName: string,
  tagSlugs?: string[],
  courseTypes?: string[],
  search?: string,
  pricing?: 'free' | 'paid',
  pagination?: { page?: number; limit?: number }
) {
  try {
    const orgId = await resolveOrgIdBySiteNameOrThrow(siteName);

    const isPaginated = pagination !== undefined;
    const limit = isPaginated ? (pagination.limit ?? ORG_COURSES_PAGE_SIZE) : PUBLIC_ORG_LANDING_PAGE_COURSE_LIMIT;
    const page = isPaginated ? (pagination.page ?? 1) : 1;
    const offset = (page - 1) * limit;

    let filteredCourseIds: string[] | undefined = undefined;
    if (tagSlugs && tagSlugs.length > 0) {
      filteredCourseIds = await getCourseIdsByTagSlugs(orgId, tagSlugs);
      if (filteredCourseIds.length === 0) {
        return {
          courses: [],
          hasMoreCourses: false,
          total: 0,
          page,
          limit,
          totalPages: 0
        };
      }
    }

    const totalCourses = await countPublishedCoursesBySiteName(
      siteName,
      filteredCourseIds,
      courseTypes,
      search,
      pricing
    );
    const courses = await getPublishedCoursesBySiteName(
      siteName,
      filteredCourseIds,
      courseTypes,
      search,
      pricing,
      limit,
      offset
    );
    const tagsByCourseId = await getCourseTagsByCourseIdsForOrganization(
      orgId,
      courses.map((course) => course.id)
    );

    return {
      courses: courses.map((course) => ({
        ...course,
        tags: tagsByCourseId[course.id] ?? []
      })),
      hasMoreCourses: offset + courses.length < totalCourses,
      total: totalCourses,
      page,
      limit,
      totalPages: Math.ceil(totalCourses / limit)
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch public courses',
      ErrorCodes.COURSES_FETCH_FAILED,
      500
    );
  }
}

/**
 * Gets one page of the organization's published learning paths that the
 * user has not joined, newest first (used in lms Explore and Home). Paths the
 * user finished are left out too; a path they were removed from comes back.
 * @param orgId - The organization ID
 * @param userId - The learner's profile ID
 * @param query - Page, limit and name or description search
 * @returns The page of paths, its pagination and `catalogTotal`, every published
 * path including the joined ones, so Explore can tell "nothing published" from
 * "joined them all"
 */
export async function getRecommendedLearningPaths(orgId: string, userId: string, query: TGetRecommendedLearningPaths) {
  try {
    const [page, catalogTotal] = await Promise.all([
      listPublicLearningPaths(orgId, { ...query, excludeMemberProfileId: userId }),
      countPublicLearningPaths(orgId)
    ]);

    return { ...page, catalogTotal };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch recommended learning paths',
      ErrorCodes.COURSES_FETCH_FAILED,
      500
    );
  }
}

/**
 * Gets public learning paths for an organization (landing page)
 * @param siteName - The organization siteName
 * @param search - Optional text search on name/description
 * @param pagination - Optional page/limit; omitted means the landing-page slice
 * @returns Published learning paths with course counts
 */
/**
 * The org landing page's hero video, ready for an anonymous visitor to play.
 * @returns null when the landing page has no playable hero video.
 * @throws AppError 404 when no organization has this site name.
 */
export async function getPublicLandingHeroVideo(siteName: string): Promise<TPublicHeroVideo | null> {
  const organization = await getOrganizationBySiteName(siteName);
  if (!organization) {
    throw new AppError('Organization not found', ErrorCodes.ORG_NOT_FOUND, 404);
  }

  const parsed = ZHeroVideo.safeParse(getLandingHeroVideo(organization.landingpage));
  if (!parsed.success) return null;

  return resolvePublicHeroVideo(parsed.data, organization.id);
}

export async function getPublicLearningPaths(
  siteName: string,
  search?: string,
  pagination?: { page?: number; limit?: number }
) {
  try {
    const orgId = await resolveOrgIdBySiteNameOrThrow(siteName);

    const isPaginated = pagination !== undefined;
    const limit = isPaginated
      ? (pagination.limit ?? ORG_LEARNING_PATHS_PAGE_SIZE)
      : PUBLIC_ORG_LANDING_PAGE_LEARNING_PATH_LIMIT;
    const page = isPaginated ? (pagination.page ?? 1) : 1;

    const result = await listPublicLearningPaths(orgId, { page, limit, search });
    const offset = (result.pagination.page - 1) * result.pagination.limit;

    return {
      learningPaths: result.data,
      hasMoreLearningPaths: offset + result.data.length < result.pagination.total,
      total: result.pagination.total,
      page: result.pagination.page,
      limit: result.pagination.limit,
      totalPages: result.pagination.totalPages
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch public learning paths',
      ErrorCodes.COURSES_FETCH_FAILED,
      500
    );
  }
}

/**
 * Reorders courses for an organization (manual display order on public surfaces)
 * @param orgId - The organization ID
 * @param orders - Array of course IDs with their new display positions
 */
export async function reorderOrgCourses(orgId: string, orders: TCourseReorder['courses']) {
  try {
    await reorderOrgCoursesQuery(orgId, orders);
  } catch (error) {
    if (error instanceof Error && error.message.includes('does not belong')) {
      throw new AppError(error.message, ErrorCodes.VALIDATION_ERROR, 400);
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to reorder courses',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Gets organization courses with role-based data filtering
 * @param orgId - The organization ID
 * @param userId - User ID for role-based filtering (required)
 * @param userRole - User's role in the organization (from context)
 * @returns Object with role and courses array
 * - Admins: all courses with totalStudents
 * - Tutors: assigned courses with totalStudents
 */
export async function getOrganizationCourses(
  orgId: string,
  userId: string,
  userRole: number,
  query: TGetOrganizationCoursesQuery & { slug?: string; title?: string }
) {
  try {
    if (!userRole) {
      throw new AppError('Invalid permissions', ErrorCodes.UNAUTHORIZED, 403);
    }

    const { page, limit, search, slug, title, type, format, status, pricing, sort, order } = query;
    const listQuery = {
      page,
      limit,
      search,
      tags: query.tags,
      type,
      format,
      status,
      pricing,
      sort,
      order
    };
    const tagSlugs = query.tags
      ?.split(',')
      .map((value) => value.trim())
      .filter(Boolean);

    let filteredCourseIds: string[] | undefined = undefined;
    if (tagSlugs && tagSlugs.length > 0) {
      filteredCourseIds = await getCourseIdsByTagSlugs(orgId, tagSlugs);
      if (filteredCourseIds.length === 0) {
        return {
          items: [],
          pagination: {
            page,
            limit,
            total: 0,
            totalPages: 0
          },
          query: listQuery
        };
      }
    }

    switch (userRole) {
      case ROLE.ADMIN: {
        const courses = await getOrgCourses({
          orgId,
          courseIds: filteredCourseIds,
          page,
          limit,
          search,
          slug,
          title,
          type,
          format,
          publishedStatus: status,
          pricing,
          sortKey: sort,
          order
        });
        const tagsByCourseId = await getCourseTagsByCourseIdsForOrganization(
          orgId,
          courses.items.map((course) => course.id)
        );

        return {
          items: courses.items.map((course) => ({
            ...course,
            tags: tagsByCourseId[course.id] ?? []
          })),
          pagination: {
            page: courses.page,
            limit: courses.limit,
            total: courses.total,
            totalPages: courses.totalPages
          },
          query: listQuery
        };
      }
      case ROLE.TUTOR: {
        const courses = await getOrgCourses({
          orgId,
          profileId: userId,
          courseIds: filteredCourseIds,
          page,
          limit,
          search,
          slug,
          title,
          type,
          format,
          publishedStatus: status,
          pricing,
          sortKey: sort,
          order
        });
        const tagsByCourseId = await getCourseTagsByCourseIdsForOrganization(
          orgId,
          courses.items.map((course) => course.id)
        );

        return {
          items: courses.items.map((course) => ({
            ...course,
            tags: tagsByCourseId[course.id] ?? []
          })),
          pagination: {
            page: courses.page,
            limit: courses.limit,
            total: courses.total,
            totalPages: courses.totalPages
          },
          query: listQuery
        };
      }
      default:
        throw new AppError('Invalid permissions', ErrorCodes.UNAUTHORIZED, 403);
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch courses',
      ErrorCodes.COURSES_FETCH_FAILED,
      500
    );
  }
}

export async function getOrganizationNavCounts(orgId: string, userId: string, userRole: number) {
  try {
    const courseProfileId = userRole === ROLE.ADMIN ? undefined : userId;
    const [courses, cohorts, media, tags, audience, learningPaths] = await Promise.all([
      countOrgCourses({ orgId, profileId: courseProfileId }),
      countCohortsByOrgForProfile(orgId, userId),
      countAssetsByOrg(orgId),
      countTagsByOrg(orgId),
      countOrgAudience(orgId),
      countLearningPathsByOrg(orgId, { tutorProfileId: courseProfileId })
    ]);

    return { courses, cohorts, media, tags, audience, learningPaths };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch organization nav counts',
      ErrorCodes.COURSES_FETCH_FAILED,
      500
    );
  }
}

/**
 * Gets user enrolled courses by organization orgId
 *
 * @param orgId - The organization ID
 * @param userId - User ID for filtering
 * @param options.nonPathOnly - Only courses with a live non-path grant that are not enroll-only in a learning path
 * @returns Array of enrolled courses
 */
export async function getUserEnrolledCourses(orgId: string, userId: string, options?: { nonPathOnly?: boolean }) {
  try {
    return await getEnrolledCourses({ orgId, profileId: userId, nonPathOnly: options?.nonPathOnly });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch enrolled courses',
      ErrorCodes.COURSES_FETCH_FAILED,
      500
    );
  }
}

/**
 * Gets one page of the user's unfinished courses and learning paths in an
 * organization, most recently active first unless the query sorts otherwise.
 * Courses inside a path the user is in are summed into that path's row
 * instead of listed on their own.
 *
 * @param orgId - The organization ID
 * @param userId - Student's profile ID
 * @param query - Page, limit, status, kind, title search, sort and order
 * @returns Page of `{ kind, data }` rows, the filtered total and counts
 */
export async function getUserEnrolled(orgId: string, userId: string, query: TGetEnrolled) {
  try {
    return await getEnrolled({ orgId, profileId: userId, ...query });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch enrolled',
      ErrorCodes.COURSES_FETCH_FAILED,
      500
    );
  }
}

/**
 * Gets one page of every completed course and learning path in an
 * organization, most recently completed first. The list is intentionally
 * wider than the endpoint name: it returns all completed work, not only
 * issued certificates, using the completion that certificate issuance
 * records. A lapsed compliance certificate stays listed with `isExpired`.
 * Each `{ kind, data }` row carries `certificateAvailable`, saying whether
 * the download guards would allow it right now. Throws 403 once the
 * caller's org membership is deactivated: the session's cached org roles
 * can still admit them for up to an hour, and `orgMemberMiddleware` refuses
 * them the same way after that.
 *
 * @param orgId - The organization ID
 * @param userId - Student's profile ID
 * @param query - Page, limit and title search
 * @returns Page of `{ kind, data }` rows and the filtered total
 */
export async function getUserEarnedCertificates(orgId: string, userId: string, query: TGetEarnedCertificates) {
  try {
    const [activeOrgMemberId, certificatesEnabled] = await Promise.all([
      getActiveOrganizationMemberIdByOrgAndProfile(orgId, userId),
      orgHasCertificatesEnabled(orgId)
    ]);

    if (!activeOrgMemberId) throw new AppError('UNAUTHORIZED', ErrorCodes.UNAUTHORIZED, 403);

    return await getEarnedCertificates({ orgId, profileId: userId, certificatesEnabled, ...query });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch certificates',
      ErrorCodes.CERTIFICATES_FETCH_FAILED,
      500
    );
  }
}

/**
 * Gets recommended courses (published courses user isn't enrolled in) for an organization
 * Used in LMS explore page
 *
 * @param orgId - The organization ID
 * @param userId - User ID to exclude enrolled courses
 * @returns Array of recommended courses
 */
export async function getRecommendedCourses(
  orgId: string,
  userId: string,
  limit?: number,
  page?: number,
  sort?: TOrganizationCourseSort,
  order?: 'asc' | 'desc'
) {
  try {
    return await getExploreCourses({ orgId, profileId: userId, limit, page, sortKey: sort, order });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch recommended courses',
      ErrorCodes.COURSES_FETCH_FAILED,
      500
    );
  }
}

/**
 * Gets courses by organization orgId
 * @param orgId - The organization orgId
 * @returns Array of courses
 */
export async function getCoursesByOrgId(orgId: string) {
  try {
    return await getCoursesById(orgId);
  } catch (error) {
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch courses',
      ErrorCodes.COURSES_FETCH_FAILED,
      500
    );
  }
}

/**
 * Gets setup data for an organization
 * @param siteName - The organization site name
 * @returns Setup data including courses, lessons, exercises, and organization info
 */
export async function getOrgSetupData(siteName: string) {
  try {
    const [organization, courses, lessons, exercises] = await Promise.all([
      getOrganizationBySiteName(siteName),
      getCoursesBySiteNameForSetup(siteName),
      getLessonsBySiteName(siteName),
      getExercisesBySiteName(siteName)
    ]);

    // Check if course is published
    const publishedCourse = courses.find((course) => course.isPublished === true);

    // Get organization avatar URL directly from organization
    const orgHasAvatarUrl = !!organization?.avatarUrl;

    return {
      isCoursePublished: !!publishedCourse,
      isCourseCreated: courses.length > 0,
      orgHasAvatarUrl,
      courseData: courses,
      lessonData: lessons,
      isLessonCreated: lessons.length > 0,
      isExerciseCreated: exercises.length > 0
    };
  } catch (error) {
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch setup data',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

async function resolveOrgPlanTriggeredBy(params: {
  checkoutOrgId: string;
  targetOrgId: string;
  triggeredBy: number;
  payload: Record<string, unknown> | null | undefined;
}): Promise<number> {
  const { checkoutOrgId, targetOrgId, triggeredBy, payload } = params;
  const checkoutMember = await getOrganizationMemberByIdAndOrg(triggeredBy, checkoutOrgId);

  if (checkoutMember?.profileId) {
    if (targetOrgId === checkoutOrgId) {
      return triggeredBy;
    }

    const primaryMemberId = await getOrganizationMemberIdByOrgAndProfile(targetOrgId, checkoutMember.profileId);

    if (primaryMemberId) {
      return primaryMemberId;
    }
  }

  const customer = payload?.customer;

  if (customer && typeof customer === 'object' && 'email' in customer && typeof customer.email === 'string') {
    const profile = await getProfileByEmail(customer.email);
    const memberId = profile ? await getOrganizationMemberIdByOrgAndProfile(targetOrgId, profile.id) : null;

    if (memberId) {
      return memberId;
    }
  }

  throw new AppError('Could not resolve organization member for plan', ErrorCodes.ORG_PLAN_CREATE_FAILED, 400);
}

/**
 * Creates a new organization plan
 * @param data - Organization plan creation data
 * @returns Created organization plan
 */
export async function createOrgPlan(data: TNewOrganizationPlan) {
  try {
    if (!data.orgId || data.triggeredBy == null || !data.subscriptionId) {
      throw new AppError('Missing organization plan fields', ErrorCodes.ORG_PLAN_CREATE_FAILED, 400);
    }

    const existingPlan = await getOrganizationPlanBySubscriptionId(data.subscriptionId);

    if (existingPlan) {
      return existingPlan;
    }

    // Subscriptions always attach to the primary organization, even if a
    // secondary org id was supplied at checkout.
    const primary = await getAccountPrimary(data.orgId);
    const targetOrgId = primary?.id ?? data.orgId;
    const triggeredBy = await resolveOrgPlanTriggeredBy({
      checkoutOrgId: data.orgId,
      targetOrgId,
      triggeredBy: data.triggeredBy,
      payload: data.payload as Record<string, unknown> | null | undefined
    });

    const subscriptionId = data.subscriptionId;
    const plan = await db.transaction(async (tx) => {
      const createdPlan = await createOrganizationPlan(
        {
          orgId: targetOrgId,
          planName: data.planName,
          subscriptionId,
          triggeredBy,
          payload: data.payload,
          isActive: true,
          provider: 'polar'
        },
        tx
      );
      await deactivateSupersededOrganizationPlans(targetOrgId, subscriptionId, tx);

      return createdPlan;
    });
    void invalidateAnalyticsPlan(targetOrgId);
    return plan;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to create organization plan',
      ErrorCodes.ORG_PLAN_CREATE_FAILED,
      500
    );
  }
}

/**
 * Updates an organization
 * @param orgId - The organization ID
 * @param data - Partial organization data to update
 * @returns Updated organization
 */

/** Nullable boolean columns, so an unset legacy row must compare equal to `false`. */
const ENTERPRISE_AUTH_FLAGS = ['disableSignup', 'disableEmailPassword', 'disableGoogleAuth'] as const;

type OrgAuthSettings = {
  signup?: { inviteOnly?: boolean };
  internalEnrollmentOnly?: boolean;
};

function hasEnterpriseAuthChange(existing: TOrganization, data: Partial<TOrganization>) {
  const flagChanged = ENTERPRISE_AUTH_FLAGS.some((key) => {
    if (!(key in data)) return false;

    return Boolean(data[key]) !== Boolean(existing[key]);
  });

  if (flagChanged) return true;

  if (!('disableSignupMessage' in data)) return false;

  return (data.disableSignupMessage ?? '') !== (existing.disableSignupMessage ?? '');
}

function hasBasicAuthChange(existing: TOrganization, data: Partial<TOrganization>) {
  const incoming = data.settings as OrgAuthSettings | null | undefined;
  if (!incoming) return false;

  const current = (existing.settings ?? {}) as OrgAuthSettings;

  return incoming.signup !== undefined && Boolean(incoming.signup?.inviteOnly) !== Boolean(current.signup?.inviteOnly);
}

function hasInternalEnrollmentEnabled(existing: TOrganization, data: Partial<TOrganization>) {
  const incoming = data.settings as OrgAuthSettings | null | undefined;
  if (!incoming?.internalEnrollmentOnly) return false;

  const current = (existing.settings ?? {}) as OrgAuthSettings;

  return !current.internalEnrollmentOnly;
}

function toBackgroundImage(customization: unknown): string {
  const auth = (customization as { auth?: { backgroundImage?: unknown } } | null | undefined)?.auth;

  return typeof auth?.backgroundImage === 'string' ? auth.backgroundImage : '';
}

function hasCustomBrandingChange(existing: TOrganization, data: Partial<TOrganization>) {
  const nextFavicon = data.favicon ?? '';
  const faviconChanged = nextFavicon !== '' && nextFavicon !== (existing.favicon ?? '');

  const nextBackground = toBackgroundImage(data.customization);
  const backgroundChanged = nextBackground !== '' && nextBackground !== toBackgroundImage(existing.customization);

  return faviconChanged || backgroundChanged;
}

/**
 * Plan gate for the Settings > Authentication > General controls, organization-level enrollment and custom branding (favicon, login background). The dashboard
 * disables the switches an org cannot use, but the same fields are writable
 * through `PUT /organization`, so the entitlement is enforced here too.
 *
 * Only *changes* are gated. The dashboard sends the whole organization on every
 * save, so an unchanged locked field must never block an otherwise allowed edit.
 */
async function assertAuthSettingsEntitlement(orgId: string, data: Partial<TOrganization>) {
  const existing = await getOrganizationById(orgId);
  if (!existing) return;

  const enterpriseChanged = hasEnterpriseAuthChange(existing, data);
  const basicChanged = hasBasicAuthChange(existing, data);

  const internalEnrollmentEnabled = hasInternalEnrollmentEnabled(existing, data);
  const brandingChanged = hasCustomBrandingChange(existing, data);

  if (!enterpriseChanged && !basicChanged && !internalEnrollmentEnabled && !brandingChanged) return;

  const isSelfHosted = env.PUBLIC_IS_SELFHOSTED === 'true';
  const activePlan = await getActiveOrganizationPlan(orgId);
  const planName = activePlan?.planName ?? PLAN.BASIC;

  if (enterpriseChanged && !isSelfHosted && !hasPlanFeature(planName, PLAN_FEATURE.SSO)) {
    throw new AppError('These authentication settings require an Enterprise plan', ErrorCodes.UPGRADE_REQUIRED, 403);
  }

  if (basicChanged && !canUseBasicAuthSettings(planName, isSelfHosted)) {
    throw new AppError('These authentication settings require a paid plan', ErrorCodes.UPGRADE_REQUIRED, 403);
  }

  if (internalEnrollmentEnabled && !isSelfHosted && !hasPlanFeature(planName, PLAN_FEATURE.ORG_ENROLLMENT)) {
    throw new AppError(
      'Organization-level enrollment requires the Growth plan or higher',
      ErrorCodes.UPGRADE_REQUIRED,
      403,
      PLAN_FEATURE.ORG_ENROLLMENT
    );
  }

  if (brandingChanged && !isSelfHosted && !hasPlanFeature(planName, PLAN_FEATURE.CUSTOM_BRANDING)) {
    throw new AppError(
      'Custom branding requires the Starter plan or higher',
      ErrorCodes.UPGRADE_REQUIRED,
      403,
      PLAN_FEATURE.CUSTOM_BRANDING
    );
  }
}

/** `dbClient` lets callers compose the organization write into their own transaction. */
export async function updateOrg(
  orgId: string,
  data: Partial<TOrganization> & { studentHome?: TStudentHomeDestination | null },
  dbClient: DbOrTxClient = db
) {
  try {
    if (data.siteName) {
      const exists = await checkSiteNameExists(data.siteName, orgId); // exclude current org
      if (exists) {
        throw new AppError('Site name already exists', ErrorCodes.SITENAME_EXISTS, 409, 'siteName');
      }
    }

    if (data.landingpage && typeof data.landingpage === 'object') {
      const landingpage = data.landingpage as Record<string, unknown>;
      const appearance = landingpage.appearance as Record<string, unknown> | undefined;

      if (appearance && appearance.kind === 'plugin') {
        const existingOrganization = await getOrganizationById(orgId);
        if (!existingOrganization) {
          throw new AppError('Organization not found', ErrorCodes.ORGANIZATION_NOT_FOUND, 404);
        }

        const existingLandingPage = existingOrganization.landingpage as Record<string, unknown> | null;
        const existingAppearance = existingLandingPage?.appearance as Record<string, unknown> | undefined;
        const isPersistedPluginAppearance =
          existingAppearance?.kind === 'plugin' &&
          existingAppearance.installationId === appearance.installationId &&
          existingAppearance.contributionId === appearance.contributionId &&
          existingAppearance.templateId === appearance.templateId &&
          existingAppearance.pluginId === appearance.pluginId &&
          existingAppearance.version === appearance.version;
        if (!isPersistedPluginAppearance) {
          throw new AppError(
            'Plugin landing templates must be activated through the plugin template route',
            ErrorCodes.INVALID_CONTRIBUTION,
            400
          );
        }

        landingpage.appearance = existingAppearance;
        landingpage.theme = existingAppearance.fallbackTheme;
      } else {
        const theme = landingpage.theme;

        if (typeof theme === 'string' && !isFreeLandingPageTheme(theme)) {
          const activePlan = await getActiveOrganizationPlan(orgId);
          const planName = activePlan?.planName ?? PLAN.BASIC;

          if (!hasPlanFeature(planName, PLAN_FEATURE.PAID_LANDING_THEMES)) {
            throw new AppError('Landing page themes require a paid plan', ErrorCodes.UPGRADE_REQUIRED, 403);
          }
        }
      }
    }

    await assertAuthSettingsEntitlement(orgId, data);

    let previousCustomDomainHostname: string | undefined;

    if (data.customDomain !== undefined || data.isCustomDomainVerified !== undefined) {
      const previousOrg = await getOrganizationById(orgId);
      const oldHost = previousOrg?.customDomain?.trim().toLowerCase();

      if (oldHost) {
        previousCustomDomainHostname = oldHost;
      }
    }

    const { studentHome, ...orgData } = data;

    let updateData = orgData;

    if (orgData.customization) {
      const apps = { ...orgData.customization.apps };
      Reflect.deleteProperty(apps, 'poll');
      const customization = { ...orgData.customization, apps };
      updateData = { ...orgData, customization };
    }

    const hasOrgUpdates = Object.values(updateData).some((value) => value !== undefined);

    const writeOrganization = async (client: DbOrTxClient) => {
      if (studentHome !== undefined) {
        const existing = await getOrganizationById(orgId, client);
        const home = await assertStudentHomeDestination(
          orgId,
          studentHome,
          (orgData.customization ?? existing?.customization ?? null) as LmsAvailabilityContext['customization'],
          client
        );
        await setOrganizationStudentHome(orgId, home, client);
      }

      if (!hasOrgUpdates) {
        return getOrganizationById(orgId, client);
      }

      return updateOrganization(orgId, updateData, client);
    };

    const organization =
      dbClient === db ? await db.transaction((tx) => writeOrganization(tx)) : await writeOrganization(dbClient);
    if (!organization) {
      throw new AppError('Organization not found', ErrorCodes.ORGANIZATION_NOT_FOUND, 404);
    }

    if (previousCustomDomainHostname) {
      untrustCustomDomainHostname(previousCustomDomainHostname);
    }

    const newCustomDomainHostname = organization.customDomain?.trim().toLowerCase();

    if (newCustomDomainHostname && organization.isCustomDomainVerified) {
      trustCustomDomainHostname(newCustomDomainHostname);
    }

    return organization;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to update organization',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Updates an organization plan
 * @param subscriptionId - Subscription ID
 * @param payload - Payload data to update
 * @returns Updated organization plan
 */
export async function updateOrgPlan(subscriptionId: string, payload: TOrganizationPlan['payload']) {
  try {
    const plan = await updateOrganizationPlan(subscriptionId, { payload });
    if (!plan) {
      throw new AppError('Organization plan not found', ErrorCodes.ORG_PLAN_NOT_FOUND, 404);
    }
    if (plan.orgId) {
      void invalidateAnalyticsPlan(plan.orgId);
    }
    return plan;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to update organization plan',
      ErrorCodes.ORG_PLAN_UPDATE_FAILED,
      500
    );
  }
}

/**
 * Activates an organization plan, creating it when the initial subscription event
 * arrived before the subscription became active.
 * @param data Organization plan activation data
 * @returns Activated or created organization plan
 */
export async function activateOrgPlan(data: TNewOrganizationPlan) {
  try {
    if (!data.subscriptionId) {
      throw new AppError('Missing organization plan fields', ErrorCodes.ORG_PLAN_CREATE_FAILED, 400);
    }

    const subscriptionId = data.subscriptionId;
    const activatedPlan = await db.transaction(async (tx) => {
      const plan = await activateOrganizationPlan(subscriptionId, data.payload, data.planName, tx);

      if (plan?.isActive && plan.orgId) {
        await deactivateSupersededOrganizationPlans(plan.orgId, subscriptionId, tx);
      }

      return plan;
    });

    if (activatedPlan) {
      if (activatedPlan.orgId) {
        void invalidateAnalyticsPlan(activatedPlan.orgId);
      }
      return activatedPlan;
    }

    return await createOrgPlan(data);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to activate organization plan',
      ErrorCodes.ORG_PLAN_UPDATE_FAILED,
      500
    );
  }
}

/**
 * Cancels an organization plan
 * @param subscriptionId - Subscription ID
 * @param payload - Payload data to update
 * @returns Updated organization plan
 */
export async function cancelOrgPlan(subscriptionId: string, payload: TOrganizationPlan['payload']) {
  try {
    const plan = await cancelOrganizationPlan(subscriptionId, payload);
    if (!plan) {
      throw new AppError('Organization plan not found', ErrorCodes.ORG_PLAN_NOT_FOUND, 404);
    }
    if (plan.orgId) {
      void invalidateAnalyticsPlan(plan.orgId);
    }
    return plan;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to cancel organization plan',
      ErrorCodes.ORG_PLAN_CANCEL_FAILED,
      500
    );
  }
}

/**
 * Invites team members to an organization
 * @param orgId - The organization ID
 * @param emails - Array of email addresses to invite
 * @param roleId - Role ID to assign (ADMIN or TUTOR)
 * @returns Array of created members
 */
export async function inviteTeamMembers(orgId: string, emails: string[], roleId: number, invitedByProfileId?: string) {
  if (!invitedByProfileId) {
    throw new AppError('Inviter profile ID is required', ErrorCodes.VALIDATION_ERROR, 400, 'invitedByProfileId');
  }

  return inviteTeamMembersSecure(orgId, emails, roleId, invitedByProfileId);
}

/**
 * Removes a team member from an organization
 * @param orgId - The organization ID
 * @param memberId - The member ID to remove
 * @returns Deleted member
 */
export async function removeTeamMember(orgId: string, memberId: number, removedByProfileId?: string) {
  try {
    const { deleted, targetEmail, revoked } = await db.transaction(async (tx) => {
      await lockOrganizationForUpdate(orgId, tx);

      const member = await getOrganizationTeamMemberById(orgId, memberId, tx);
      if (!member) {
        throw new AppError('Team member not found', ErrorCodes.ORG_TEAM_REMOVE_FAILED, 404);
      }

      if (member.profileId && member.profileId === removedByProfileId) {
        throw new AppError('You cannot remove yourself from the team', ErrorCodes.ORG_TEAM_REMOVE_SELF, 400);
      }

      const removed = await deleteOrganizationMember(orgId, memberId, tx);
      if (!removed) {
        throw new AppError('Team member not found', ErrorCodes.ORG_TEAM_REMOVE_FAILED, 404);
      }

      if ((await countOrganizationAdmins(orgId, tx)) < 1) {
        throw new AppError('The organization must keep at least one admin', ErrorCodes.ORG_TEAM_LAST_ADMIN, 400);
      }

      const removedEmail = removed.email?.toLowerCase() ?? null;
      const revokedInvites =
        removedEmail && removedByProfileId
          ? await revokeActiveOrganizationInvitesByEmails(orgId, [removedEmail], removedByProfileId, tx)
          : [];

      return { deleted: removed, targetEmail: removedEmail, revoked: revokedInvites };
    });

    if (deleted.profileId) {
      try {
        await revokeUserOAuthGrantsInOrganization(deleted.profileId, orgId);
        await refreshOrgHasWebhookEndpoints(orgId);
      } catch (error) {
        console.error('Failed to revoke OAuth grants after member removal:', error);
      }
    }

    await emitOrganizationMemberWebhookEvent('organization.member.removed', orgId, deleted, removedByProfileId ?? null);

    if (targetEmail && removedByProfileId && revoked.length > 0) {
      await recordOrganizationInviteAudits(
        revoked.map((invite) => ({
          inviteId: invite.id,
          organizationId: orgId,
          eventType: 'REVOKED' as const,
          actorProfileId: removedByProfileId,
          targetEmail,
          ipAddress: null,
          userAgent: null,
          metadata: { reason: 'member_removed' }
        }))
      );
    }

    return deleted;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to remove team member',
      ErrorCodes.ORG_TEAM_REMOVE_FAILED,
      500
    );
  }
}

/**
 * Helper function to sum array object values by key
 */
function sumArrObject<T>(arr: T[], key: keyof T): number {
  return arr.reduce((sum, item) => sum + ((item[key] as number) || 0), 0);
}

/**
 * Helper function to calculate percentage with rounding
 */
function calcPercentageWithRounding(a: number, b: number): number {
  if (b === 0) {
    return 0;
  }
  const rawPercentage = (a / b) * 100;
  const fixedString = rawPercentage.toFixed(1);
  const roundedNumber = parseFloat(fixedString);
  return isNaN(roundedNumber) ? 0 : roundedNumber;
}

/**
 * Gets user analytics for an organization
 * @param userId - The user ID (profile ID)
 * @param orgId - The organization ID
 * @returns User analytics data including courses, progress, and grades
 */
export async function getUserAnalytics(userId: string, orgId: string) {
  try {
    // Get user profile
    const profile = await getProfileById(userId);
    if (!profile) {
      throw new AppError('User profile not found', ErrorCodes.PROFILE_NOT_FOUND, 404);
    }

    // Get last login
    const lastSeen = await getLastLogin(orgId, userId);

    // Get courses for this org where user is enrolled
    const courses = await getEnrolledCourses({ orgId, profileId: userId, includeUnopenable: true });

    // Build analytics data for each course
    const coursesWithStats = await Promise.all(
      courses.map(async (course) => {
        let userExercisesStats: Awaited<ReturnType<typeof getUserExercisesStats>> | null;
        try {
          userExercisesStats = await getUserExercisesStats(course.id, userId, { failOnError: true });
        } catch (error) {
          console.error('getUserAnalytics course exercises error:', error);
          userExercisesStats = null;
        }

        let courseProgress: Awaited<ReturnType<typeof getProfileCourseProgress>> | null;
        try {
          courseProgress = await getProfileCourseProgress(course.id, userId, { failOnError: true });
        } catch (error) {
          console.error('getUserAnalytics course progress error:', error);
          courseProgress = null;
        }

        const gradedExercises = (userExercisesStats ?? []).filter((exercises) => exercises.status === 3);
        const totalEarnedPoints = sumArrObject(gradedExercises, 'score');
        const totalPoints = sumArrObject(gradedExercises, 'totalPoints');

        const gradeablePoints = totalPoints > 0;
        const averageGrade = gradeablePoints ? calcPercentageWithRounding(totalEarnedPoints, totalPoints) : null;

        const progressData = courseProgress ?? {
          lessons_count: 0,
          lessons_completed: 0,
          exercises_count: 0,
          exercises_completed: 0,
          activities_count: 0,
          activities_completed: 0
        };
        // A course's work is its lessons, its exercises and its activities,
        // matching `calcCourseProgress` in the dashboard and the audience
        // roster. The exercise counts were already here; only the percentage
        // ignored them, so a learner who watched everything and submitted
        // nothing read 100%.
        const completedItems =
          (progressData.lessons_completed || 0) +
          (progressData.exercises_completed || 0) +
          (progressData.activities_completed || 0);
        const totalItems =
          (progressData.lessons_count || 0) +
          (progressData.exercises_count || 0) +
          (progressData.activities_count || 0);
        const progressPercentage = courseProgress ? calcPercentageWithRounding(completedItems, totalItems) : 0;

        return {
          ...course,
          ...progressData,
          progress_failed: courseProgress === null,
          progress_percentage: progressPercentage,
          average_grade: averageGrade,
          exercises: userExercisesStats
        };
      })
    );

    // Overall progress folds the same items as the rows above, so the headline
    // figure and the per-course rows cannot disagree. Courses whose progress
    // lookup failed stay excluded, as main does.
    const progressCourses = coursesWithStats.filter((course) => !course.progress_failed);
    const totalItems = progressCourses.reduce(
      (acc, course) =>
        acc + (course.lessons_count || 0) + (course.exercises_count || 0) + (course.activities_count || 0),
      0
    );
    const completedItems = progressCourses.reduce(
      (acc, course) =>
        acc + (course.lessons_completed || 0) + (course.exercises_completed || 0) + (course.activities_completed || 0),
      0
    );
    const overallCourseProgress = calcPercentageWithRounding(completedItems, totalItems);

    const graded = coursesWithStats.filter(
      (course): course is (typeof coursesWithStats)[number] & { average_grade: number } => course.average_grade !== null
    );
    const gradeTotal = graded.reduce((sum, course) => sum + course.average_grade, 0);
    const overallAverageGrade = graded.length === 0 ? null : Math.round(gradeTotal / graded.length);

    return {
      user: {
        id: userId,
        fullName: profile.fullname || '',
        email: profile.email || '',
        avatarUrl: profile.avatarUrl || '',
        lastSeen: lastSeen || undefined
      },
      courses: coursesWithStats,
      overallCourseProgress,
      overallAverageGrade
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch user analytics',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

export async function deleteOrganization(orgId: string): Promise<void> {
  await deleteOrganizationById(orgId);
}

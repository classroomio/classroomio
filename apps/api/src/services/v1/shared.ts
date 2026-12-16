import { getCourseOrganizationId } from '@cio/db/queries/tag';
import { getCourseSectionById } from '@cio/db/queries/course';
import { getLessonById, type LessonById } from '@cio/db/queries/lesson';
import type { TCourseSection } from '@cio/db/types';
import {
  getCohortMemberByProfileId,
  getCohortMemberRole,
  getCohortOrganizationId,
  isCohortMember,
  isOrgAdminByCohortId
} from '@cio/db/queries/cohort';
import {
  canAccessCourseSubmissions,
  getGroupMemberIdByCourseAndProfile,
  isCourseTeamMemberOrOrgAdmin,
  isUserCourseMemberOrOrgAdmin
} from '@cio/db/queries/group';
import { ensureProgramCourseAccess } from '@cio/core/services/course/course';
import {
  getOrganizationMemberIdByOrgAndProfile,
  getOrganizationMemberRoleId,
  getOrganizationMembersByNormalizedEmails,
  getUserOrgRolesMap
} from '@cio/db/queries/organization';
import { ROLE } from '@cio/utils/constants';
import { hasMemberProfileField, type TPublicApiMemberProfileFields } from '@cio/utils/validation/public-api';
import type { TUpdateProfile } from '@cio/utils/validation/account';
import { AppError, ErrorCodes } from '@api/utils/errors';

export type TPublicApiPagination = { page: number; limit: number; total: number; totalPages: number };

export function toPublicApiPagination(page: number, limit: number, total: number): TPublicApiPagination {
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  return { page, limit, total, totalPages };
}

/** Pages an already-loaded list, for services whose dashboard query has no paging of its own. */
export function paginateInMemory<T>(items: T[], query: { page: number; limit: number }) {
  const start = (query.page - 1) * query.limit;

  return {
    items: items.slice(start, start + query.limit),
    pagination: toPublicApiPagination(query.page, query.limit, items.length)
  };
}

export function assertAutomationActor(actorId: string | null): asserts actorId is string {
  if (!actorId) {
    throw new AppError('Automation actor is required', ErrorCodes.UNAUTHORIZED, 401);
  }
}

const MEMBER_PROFILE_FIELD_KEYS = ['name', 'username', 'avatarUrl', 'locale'] as const;

/** Throws 400, naming the first profile field sent, if the member has not joined yet and so has no profile. */
export function assertMemberHasJoined(
  profileId: string | null | undefined,
  payload: TPublicApiMemberProfileFields
): asserts profileId is string {
  if (!profileId) {
    throw new AppError(
      'Only members who have joined have a profile to update. A pending member has no profile yet',
      ErrorCodes.VALIDATION_ERROR,
      400,
      MEMBER_PROFILE_FIELD_KEYS.find((key) => payload[key] !== undefined)
    );
  }
}

/**
 * A profile is global to the person, so an org admin may rewrite one only when every active
 * membership it has is in this organization. Anyone may edit their own.
 */
export async function assertProfileEditableByOrganization(
  orgId: string,
  actorId: string | null,
  profileId: string
): Promise<void> {
  if (actorId && actorId === profileId) return;

  const memberships = await getUserOrgRolesMap(profileId);
  const belongsToOtherOrganization = Object.keys(memberships).some((memberOrgId) => memberOrgId !== orgId);

  if (belongsToOtherOrganization) {
    throw new AppError(
      'This person belongs to other organizations, so only they can change their profile',
      ErrorCodes.FORBIDDEN,
      403
    );
  }
}

/** The profile fields of a member update body, named as the account service names them; null when none are sent. */
export function toProfileUpdate(payload: TPublicApiMemberProfileFields): TUpdateProfile | null {
  if (!hasMemberProfileField(payload)) {
    return null;
  }

  return {
    fullname: payload.name,
    username: payload.username,
    avatarUrl: payload.avatarUrl,
    locale: payload.locale
  };
}

export async function assertCohortBelongsToOrganization(orgId: string, cohortId: string): Promise<void> {
  const cohortOrganizationId = await getCohortOrganizationId(cohortId);
  if (!cohortOrganizationId || cohortOrganizationId !== orgId) {
    throw new AppError('Cohort not found', ErrorCodes.COHORT_NOT_FOUND, 404);
  }
}

export async function assertCourseBelongsToOrganization(orgId: string, courseId: string): Promise<void> {
  const courseOrganizationId = await getCourseOrganizationId(courseId);
  if (!courseOrganizationId || courseOrganizationId !== orgId) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }
}

export async function assertProfileBelongsToOrganization(orgId: string, profileId: string): Promise<void> {
  const memberId = await getOrganizationMemberIdByOrgAndProfile(orgId, profileId);
  if (!memberId) {
    throw new AppError('Profile not found', ErrorCodes.PROFILE_NOT_FOUND, 404);
  }
}

/**
 * Email twin of assertProfileBelongsToOrganization. Distinguishes joined members
 * (profile bound) from pending ones (invited, no profile yet) so callers cannot
 * mistake "pending" for "joined" and write email-only access rows.
 * Archived members are refused here instead of gaining a course seat they cannot use.
 */
export async function assertEmailBelongsToOrganization(
  orgId: string,
  email: string
): Promise<{ profileId: string | null; status: string; roleId: number; joined: boolean }> {
  const members = await getOrganizationMembersByNormalizedEmails(orgId, [email]);
  if (members.length === 0) {
    throw new AppError(
      'No organization member with this email. Use the course invites endpoints to onboard someone new',
      ErrorCodes.PROFILE_NOT_FOUND,
      404
    );
  }

  const member = members.find((candidate) => candidate.profileId) ?? members[0];

  if (member && member.status !== 'ACTIVE') {
    throw new AppError(
      'This email belongs to an archived organization member. Restore them in the dashboard before adding them to a course',
      ErrorCodes.ORG_MEMBER_ARCHIVED,
      409,
      'email'
    );
  }

  const profileId = member?.profileId ?? null;

  return { profileId, status: member.status, roleId: member.roleId, joined: profileId !== null };
}

/**
 * Mirrors `orgTeamMemberMiddleware` for the key's creator: the actor must be an org admin or tutor.
 * Returns the actor's role. Throws 401 without an actor and 403 otherwise.
 */
export async function assertOrgTeamMember(orgId: string, actorId: string | null): Promise<number> {
  assertAutomationActor(actorId);

  const roleId = await getOrganizationMemberRoleId(orgId, actorId);
  if (roleId === ROLE.ADMIN || roleId === ROLE.TUTOR) {
    return roleId;
  }

  throw new AppError(
    'Automation actor must be an organization admin or tutor',
    ErrorCodes.ORG_TEAM_NOT_AUTHORIZED,
    403
  );
}

/**
 * Mirrors `orgMemberMiddleware` for the key's creator: the actor must hold any role in the org.
 * Throws 401 without an actor and 403 otherwise.
 */
export async function assertOrgMember(orgId: string, actorId: string | null): Promise<void> {
  assertAutomationActor(actorId);

  const roleId = await getOrganizationMemberRoleId(orgId, actorId);
  if (roleId !== null) {
    return;
  }

  throw new AppError('Automation actor must be an organization member', ErrorCodes.UNAUTHORIZED, 403);
}

/**
 * Mirrors `orgAdminMiddleware` for the key's creator: the actor must be an org admin.
 * Throws 401 without an actor and 403 otherwise.
 */
export async function assertOrgAdmin(orgId: string, actorId: string | null): Promise<void> {
  assertAutomationActor(actorId);

  const roleId = await getOrganizationMemberRoleId(orgId, actorId);
  if (roleId === ROLE.ADMIN) {
    return;
  }

  throw new AppError('Automation actor must be an organization admin', ErrorCodes.ORG_TEAM_NOT_AUTHORIZED, 403);
}

/**
 * Mirrors `cohortMemberMiddleware` for the key's creator: the actor must be a member of the cohort or an org admin.
 * Throws 401 without an actor and 403 otherwise.
 */
export async function assertCohortMemberOrOrgAdmin(cohortId: string, actorId: string | null): Promise<void> {
  assertAutomationActor(actorId);

  const [isMember, isOrgAdmin] = await Promise.all([
    isCohortMember(cohortId, actorId),
    isOrgAdminByCohortId(cohortId, actorId)
  ]);

  if (isMember || isOrgAdmin) {
    return;
  }

  throw new AppError(
    'Automation actor must be a cohort member or an organization admin',
    ErrorCodes.COHORT_FORBIDDEN,
    403
  );
}

/**
 * Mirrors `cohortTeamMemberMiddleware` for the key's creator: the actor must be a cohort tutor/admin or an org admin.
 * Throws 401 without an actor and 403 otherwise.
 */
export async function assertCohortTeamMemberOrOrgAdmin(cohortId: string, actorId: string | null): Promise<void> {
  assertAutomationActor(actorId);

  const [roleId, isOrgAdmin] = await Promise.all([
    getCohortMemberRole(cohortId, actorId),
    isOrgAdminByCohortId(cohortId, actorId)
  ]);

  if (roleId === ROLE.TUTOR || roleId === ROLE.ADMIN || isOrgAdmin) {
    return;
  }

  throw new AppError(
    'Automation actor must be a cohort tutor/admin or an organization admin',
    ErrorCodes.COHORT_FORBIDDEN,
    403
  );
}

/**
 * Mirrors `cohortNewsfeedCommentAuthorOrTeamMiddleware` for the key's creator: the actor must be the comment's
 * author, a cohort tutor/admin, or an org admin. Throws 401 without an actor and 403 otherwise.
 */
export async function assertCohortNewsfeedCommentAuthorOrTeam(
  cohortId: string,
  actorId: string | null,
  commentAuthorMemberId: string | null
): Promise<void> {
  assertAutomationActor(actorId);

  const [actorMember, roleId, isOrgAdmin] = await Promise.all([
    getCohortMemberByProfileId(cohortId, actorId),
    getCohortMemberRole(cohortId, actorId),
    isOrgAdminByCohortId(cohortId, actorId)
  ]);

  const isAuthor = Boolean(actorMember && commentAuthorMemberId && actorMember.id === commentAuthorMemberId);
  if (isAuthor || roleId === ROLE.TUTOR || roleId === ROLE.ADMIN || isOrgAdmin) {
    return;
  }

  throw new AppError('Only the comment author or a cohort team member can do this', ErrorCodes.COHORT_FORBIDDEN, 403);
}

/**
 * Mirrors `courseMemberMiddleware` for the key's creator: the actor must be a course member (including program
 * access) or an org admin. Throws 401 without an actor and 403 otherwise.
 */
export async function assertCourseMemberOrOrgAdmin(courseId: string, actorId: string | null): Promise<void> {
  assertAutomationActor(actorId);

  const isAllowed = await isUserCourseMemberOrOrgAdmin(courseId, actorId);
  if (isAllowed) {
    return;
  }

  const hasProgramAccess = await ensureProgramCourseAccess(courseId, actorId);
  if (hasProgramAccess) {
    return;
  }

  throw new AppError('Automation actor must be a course member or an organization admin', ErrorCodes.FORBIDDEN, 403);
}

export async function assertCourseTeamMemberOrOrgAdmin(courseId: string, actorId: string | null): Promise<void> {
  assertAutomationActor(actorId);

  const isAllowed = await isCourseTeamMemberOrOrgAdmin(courseId, actorId);
  if (!isAllowed) {
    throw new AppError(
      'Automation actor must be a course tutor/admin or an organization admin',
      ErrorCodes.FORBIDDEN,
      403
    );
  }
}

/**
 * Mirrors `courseGraderMiddleware` for the key's creator: the actor must be a course tutor/admin, an org admin, or an
 * org tutor mentoring a cohort that includes the course. Throws 401 without an actor and 403 otherwise.
 */
export async function assertCourseGrader(courseId: string, actorId: string | null): Promise<void> {
  assertAutomationActor(actorId);

  const isAllowed = await canAccessCourseSubmissions(courseId, actorId);
  if (!isAllowed) {
    throw new AppError(
      'Automation actor must be able to grade this course: a course tutor/admin, a cohort mentor or an organization admin',
      ErrorCodes.FORBIDDEN,
      403
    );
  }
}

export async function assertSectionInCourse(courseId: string, sectionId: string): Promise<TCourseSection> {
  const section = await getCourseSectionById(sectionId);
  if (!section || section.courseId !== courseId) {
    throw new AppError('Course section not found', ErrorCodes.COURSE_SECTION_NOT_FOUND, 404);
  }

  return section;
}

export async function assertLessonInCourse(courseId: string, lessonId: string): Promise<LessonById> {
  const lesson = await getLessonById(lessonId);
  if (!lesson || lesson.courseId !== courseId) {
    throw new AppError('Lesson not found', ErrorCodes.LESSON_NOT_FOUND, 404);
  }

  return lesson;
}

/** Edit is author-only, as in the dashboard UI; delete also allows the course team and org admins. */
export async function assertLessonCommentAuthorOrTeam(
  courseId: string,
  actorId: string | null,
  commentAuthorMemberId: string | null,
  action: 'edit' | 'delete'
): Promise<void> {
  assertAutomationActor(actorId);

  const actorMemberId = await getGroupMemberIdByCourseAndProfile(courseId, actorId);
  if (actorMemberId && actorMemberId === commentAuthorMemberId) {
    return;
  }

  if (action === 'delete' && (await isCourseTeamMemberOrOrgAdmin(courseId, actorId))) {
    return;
  }

  const message =
    action === 'edit'
      ? 'Only the comment author can edit this comment'
      : 'Only the comment author or a course team member can delete this comment';
  throw new AppError(message, ErrorCodes.FORBIDDEN, 403);
}

export async function assertCourseTeamAccess(orgId: string, actorId: string | null, courseId: string): Promise<void> {
  await assertCourseBelongsToOrganization(orgId, courseId);
  await assertCourseTeamMemberOrOrgAdmin(courseId, actorId);
}

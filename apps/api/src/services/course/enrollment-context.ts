import { ROLE } from '@cio/utils/constants';
import { COURSE_DIRECT_COHORT_ID } from '@cio/utils/constants/course-cohort';
import { getCourseEnrollmentGroups, type TCourseEnrollmentGroup } from '@cio/db/queries/cohort';
import { listProfileCourseEnrollments } from '@cio/db/queries/cohort/enrollment';
import { isCourseTeamMemberOrOrgAdmin } from '@cio/db/queries/group';
import { AppError, ErrorCodes } from '@api/utils/errors';

export type TCourseEnrollment = {
  groupId: string;
  groupMemberId: string;
  roleId: number;
  cohortId: string | null;
  cohortCourseId: string | null;
};

export type TCourseCohortLink = Pick<
  TCourseEnrollmentGroup,
  'cohortId' | 'cohortName' | 'cohortStatus' | 'startsAt' | 'endsAt'
>;

/** The cohorts this course is linked to, oldest link first. */
export async function listCourseCohortLinks(courseId: string): Promise<TCourseCohortLink[]> {
  const groups = await getCourseEnrollmentGroups(courseId);

  return groups
    .filter((group) => group.cohortId)
    .map(({ cohortId, cohortName, cohortStatus, startsAt, endsAt }) => ({
      cohortId,
      cohortName,
      cohortStatus,
      startsAt,
      endsAt
    }));
}

/**
 * The enrollment groups a staff view reads: one cohort's link group, the Direct group (`cohortId = 'direct'`), or
 * every group of the course when `cohortId` is omitted (returns undefined, meaning "no group filter").
 */
export async function resolveCourseGroupScope(courseId: string, cohortId?: string): Promise<string[] | undefined> {
  if (!cohortId) return undefined;

  const groups = await getCourseEnrollmentGroups(courseId);
  const group = findScopeGroup(groups, cohortId);

  if (!group) {
    throw new AppError('This cohort is not linked to the course', ErrorCodes.COHORT_NOT_FOUND, 404);
  }

  return [group.groupId];
}

/**
 * The single group a write acts in (posting to the newsfeed, marking attendance). Requires a cohort or Direct.
 */
export async function resolveCourseWriteGroup(courseId: string, cohortId: string | undefined): Promise<string> {
  const groups = await getCourseEnrollmentGroups(courseId);
  const hasCohorts = groups.some((group) => group.cohortId);
  const scopeId = cohortId ?? (hasCohorts ? undefined : COURSE_DIRECT_COHORT_ID);
  const group = scopeId ? findScopeGroup(groups, scopeId) : null;

  if (!group) {
    throw new AppError('Choose a cohort, or Direct, first', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return group.groupId;
}

function findScopeGroup(groups: TCourseEnrollmentGroup[], cohortId: string): TCourseEnrollmentGroup | null {
  if (cohortId === COURSE_DIRECT_COHORT_ID) {
    return groups.find((group) => !group.cohortId) ?? null;
  }

  return groups.find((group) => group.cohortId === cohortId) ?? null;
}

/**
 * The enrollment a profile acts in on a course.
 *
 * - `enrollmentId` selects one of the profile's own enrollments (a student switching to a previous enrollment).
 * - `cohortId` selects the profile's enrollment in that cohort, or Direct.
 * - Otherwise: staff use their most privileged enrollment, preferring Direct; students use the open enrollment that
 *   was active most recently.
 *
 * Returns null when the profile has no enrollment on the course (an org admin who never joined it).
 */
export async function resolveCourseEnrollment(
  courseId: string,
  profileId: string,
  options: { cohortId?: string; enrollmentId?: string } = {}
): Promise<TCourseEnrollment | null> {
  const enrollments = await listProfileCourseEnrollments(courseId, profileId);
  if (enrollments.length === 0) return null;

  if (options.enrollmentId) {
    const selected = enrollments.find((enrollment) => enrollment.groupMemberId === options.enrollmentId);
    if (!selected) {
      throw new AppError('Enrollment not found', ErrorCodes.NOT_FOUND, 404);
    }

    return toEnrollment(selected);
  }

  if (options.cohortId) {
    const selected = enrollments.find((enrollment) =>
      options.cohortId === COURSE_DIRECT_COHORT_ID ? !enrollment.cohortId : enrollment.cohortId === options.cohortId
    );

    if (selected) return toEnrollment(selected);
  }

  const staff = enrollments.filter((enrollment) => enrollment.roleId !== ROLE.STUDENT);
  if (staff.length > 0) {
    const [preferred] = [...staff].sort(
      (left, right) => left.roleId - right.roleId || Number(Boolean(left.cohortId)) - Number(Boolean(right.cohortId))
    );

    return toEnrollment(preferred!);
  }

  const open = enrollments.filter((enrollment) => enrollment.isOpen);
  const candidates = open.length > 0 ? open : enrollments;
  const [mostRecent] = [...candidates].sort((left, right) => compareDesc(left.lastActiveAt, right.lastActiveAt));

  return toEnrollment(mostRecent!);
}

function compareDesc(left: string | null, right: string | null): number {
  return new Date(right ?? 0).getTime() - new Date(left ?? 0).getTime();
}

function toEnrollment(row: {
  groupId: string;
  groupMemberId: string;
  roleId: number;
  cohortId: string | null;
  cohortCourseId: string | null;
}): TCourseEnrollment {
  return {
    groupId: row.groupId,
    groupMemberId: row.groupMemberId,
    roleId: row.roleId,
    cohortId: row.cohortId,
    cohortCourseId: row.cohortCourseId
  };
}

/**
 * The enrollment groups whose learner data a viewer may read on a course: for staff, their cohort filter (undefined
 * when they view every cohort); for students, the groups of their own enrollments.
 */
export async function resolveViewerGroupIds(
  courseId: string,
  profileId: string,
  viewer: { cohortId?: string } = {}
): Promise<string[] | undefined> {
  if (await isCourseTeamMemberOrOrgAdmin(courseId, profileId)) {
    return resolveCourseGroupScope(courseId, viewer.cohortId);
  }

  const enrollments = await listProfileCourseEnrollments(courseId, profileId);

  return enrollments.map((enrollment) => enrollment.groupId);
}

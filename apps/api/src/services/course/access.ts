import { ContentType, ROLE } from '@cio/utils/constants';
import { assertStudentCanAccessContent } from '@cio/core/services/course/progression';
import { ensureProgramCourseAccess, isCourseClosedByUnpublishedPaths } from '@cio/core/services/course/course';
import { getCourseById } from '@cio/db/queries/course/course';
import { listCourseIdsUsingAssetInLessons } from '@cio/db/queries/assets';
import { getCourseMemberAccess, getCourseProgramAccess, getUserCourseRole } from '@cio/db/queries/group';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { getCachedCourseContentItemsForStudentAccessCheck } from '@api/utils/redis/course-content-cache';
import { assertCourseNotLockedForStudent } from '@api/services/learning-path';

const DEFAULT_CONTENT_GROUPING = true;

/**
 * Whether a profile can open a course: course team member, org admin, a
 * learner with a live enrollment grant, or a member of a program that
 * includes it. Backfills program members into the course group, and throws
 * when that backfill is blocked or when a learning path still locks the
 * course for the learner.
 */
export async function canProfileOpenCourse(courseId: string, profileId: string): Promise<boolean> {
  const { hasLiveGrant, isTeamMemberOrAdmin } = await getCourseMemberAccess(courseId, profileId);

  if (isTeamMemberOrAdmin) {
    return true;
  }

  if (!hasLiveGrant && !(await ensureProgramCourseAccess(courseId, profileId))) {
    return false;
  }

  await assertCourseNotLockedForStudent(courseId, profileId);

  return true;
}

/**
 * Read-only counterpart of `canProfileOpenCourse`: never backfills and never
 * throws on the student limit.
 */
export async function canProfileReachCourse(courseId: string, profileId: string): Promise<boolean> {
  const { hasLiveGrant, isTeamMemberOrAdmin } = await getCourseMemberAccess(courseId, profileId);

  if (hasLiveGrant || isTeamMemberOrAdmin) {
    return true;
  }

  const programAccess = await getCourseProgramAccess(courseId, profileId);

  return Boolean(programAccess?.organizationId);
}

/**
 * `canProfileReachCourse` for what a learner sees of a course outside it, such as its community threads: course
 * team members, org admins, and program admins or tutors who are not a student of the course reach it whether or
 * not it is published, and anyone else only once it is published and, when they reach it only through learning
 * paths, one of those paths is published too.
 */
export async function canProfileReachPublishedCourse(courseId: string, profileId: string): Promise<boolean> {
  const { hasLiveGrant, isMember, isTeamMemberOrAdmin } = await getCourseMemberAccess(courseId, profileId);
  if (isTeamMemberOrAdmin) return true;

  const programAccess = await getCourseProgramAccess(courseId, profileId);
  const reachesThroughProgram = Boolean(programAccess?.organizationId);
  const isProgramStaffOffCourse = !isMember && reachesThroughProgram && programAccess?.roleId !== ROLE.STUDENT;
  if (isProgramStaffOffCourse) return true;

  if (!hasLiveGrant && !reachesThroughProgram) return false;

  const [course] = await getCourseById(courseId);
  if (course?.isPublished !== true) return false;

  const isClosedByUnpublishedPaths = await isCourseClosedByUnpublishedPaths(courseId, profileId);

  return !isClosedByUnpublishedPaths;
}

/**
 * Throws 404 for a STUDENT-role member when the course is unpublished, or when they reach it only
 * through unpublished learning paths and are neither an org admin nor a program member. Other roles,
 * and an org admin or course team member holding a student row (say from a student invite), are left
 * untouched.
 */
async function assertStudentSeesCourse(
  course: { id: string; isPublished: boolean | null },
  roleId: number | null | undefined,
  profileId: string
): Promise<void> {
  if (roleId !== ROLE.STUDENT) return;

  const isHidden = !course.isPublished || (await isCourseClosedByUnpublishedPaths(course.id, profileId));
  if (!isHidden) return;

  const { isTeamMemberOrAdmin } = await getCourseMemberAccess(course.id, profileId);
  if (isTeamMemberOrAdmin) return;

  throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
}

/**
 * Blocks a STUDENT-role member from reading an unpublished course at all
 * (individual content, listings, everything), or a course they reach only
 * through unpublished learning paths. Non-student roles (tutor/admin authoring
 * the course) and courses that don't resolve are left untouched.
 */
export async function assertEnrolledStudentCourseAccess(params: {
  courseId: string;
  profileId: string;
}): Promise<void> {
  const [courseRow, roleId] = await Promise.all([
    getCourseById(params.courseId),
    getUserCourseRole(params.courseId, params.profileId)
  ]);

  const course = courseRow[0];
  if (!course) return;

  await assertStudentSeesCourse(course, roleId, params.profileId);
}

/**
 * Throws 403 unless the profile can open the course, then applies the student visibility rules
 * of {@link assertEnrolledStudentCourseAccess}: the same gate as the course-member middleware.
 */
export async function assertProfileCanOpenCourse(params: { courseId: string; profileId: string }): Promise<void> {
  const isAllowed = await canProfileOpenCourse(params.courseId, params.profileId);
  if (!isAllowed) {
    throw new AppError(
      'You must be a member of this course to perform this action',
      ErrorCodes.ORG_TEAM_NOT_AUTHORIZED,
      403
    );
  }

  await assertEnrolledStudentCourseAccess(params);
}

export async function assertEnrolledStudentContentAccess(params: {
  courseId: string;
  profileId: string;
  contentId: string;
  type: ContentType.Lesson | ContentType.Exercise | ContentType.Activity;
}): Promise<void> {
  await assertCourseNotLockedForStudent(params.courseId, params.profileId);

  const [courseRow, roleId, contentItems] = await Promise.all([
    getCourseById(params.courseId),
    getUserCourseRole(params.courseId, params.profileId),
    getCachedCourseContentItemsForStudentAccessCheck(params.courseId, params.profileId)
  ]);

  const course = courseRow[0];
  if (!course) return;

  await assertStudentSeesCourse(course, roleId, params.profileId);

  const isContentGroupingEnabled = course.metadata?.isContentGroupingEnabled ?? DEFAULT_CONTENT_GROUPING;
  const progressionMode = course.metadata?.progressionMode ?? 'free';

  await assertStudentCanAccessContent({
    courseId: params.courseId,
    profileId: params.profileId,
    roleId,
    contentId: params.contentId,
    type: params.type,
    progressionMode,
    contentRows: contentItems,
    isContentGroupingEnabled
  });
}

/**
 * Whether a profile may stream an HLS asset: org team members always, a
 * learner only when the asset is placed in a published lesson of a course
 * they can reach.
 */
export async function canProfileStreamAsset(
  orgId: string,
  assetId: string,
  profileId: string,
  roleId: number
): Promise<boolean> {
  if (roleId === ROLE.ADMIN || roleId === ROLE.TUTOR) {
    return true;
  }

  const courseIds = await listCourseIdsUsingAssetInLessons(assetId, orgId);

  for (const courseId of courseIds) {
    const [course] = await getCourseById(courseId);
    if (!course?.isPublished) continue;

    if (await canProfileReachCourse(courseId, profileId)) {
      return true;
    }
  }

  return false;
}

/**
 * Whether the signed-in caller may stream an asset through the session branch of the HLS and transcript routes.
 * Membership of the asset's organization is not enough: learners must pass the same entitlement as the HLS cookie.
 */
export async function canSessionStreamAsset(
  asset: { id: string; organizationId: string },
  userId: string | undefined,
  orgRoles: Record<string, number>
): Promise<boolean> {
  const roleId = orgRoles[asset.organizationId];
  if (roleId === undefined || !userId) return false;

  return canProfileStreamAsset(asset.organizationId, asset.id, userId, roleId);
}

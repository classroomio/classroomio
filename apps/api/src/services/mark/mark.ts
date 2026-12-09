import { AppError, ErrorCodes } from '@api/utils/errors';
import { getMarksByCourseId } from '@cio/db/queries/mark';
import { isCourseTeamMemberOrOrgAdmin } from '@cio/db/queries/group';
import { resolveCourseEnrollment, resolveCourseGroupScope } from '@api/services/course/enrollment-context';
import type { TCourseViewerQuery } from '@cio/utils/validation/course';

export type MarksViewerScope = {
  canViewAllMarks: boolean;
  groupMemberId: string | null;
  /** Enrollment groups an instructor's view is limited to; every group when undefined. */
  groupIds?: string[];
};

/**
 * Instructors (course admin/tutor or org admin) may see every learner's scores.
 * Students are scoped to their own group membership.
 */
export async function resolveMarksViewerScope(
  courseId: string,
  profileId: string,
  viewer: TCourseViewerQuery = {}
): Promise<MarksViewerScope> {
  const canViewAllMarks = await isCourseTeamMemberOrOrgAdmin(courseId, profileId);

  if (canViewAllMarks) {
    const groupIds = await resolveCourseGroupScope(courseId, viewer.cohortId);

    return { canViewAllMarks: true, groupMemberId: null, groupIds };
  }

  const enrollment = await resolveCourseEnrollment(courseId, profileId, { enrollmentId: viewer.enrollment });
  return { canViewAllMarks: false, groupMemberId: enrollment?.groupMemberId ?? null };
}

/**
 * Gets marks for a course
 * Marks are computed from submissions and exercises using a database function
 * @param courseId Course ID
 * @param profileId Viewing user's profile ID
 * @returns Array of mark records visible to the viewer
 */
export async function getMarks(courseId: string, profileId: string, viewer: TCourseViewerQuery = {}) {
  try {
    const { canViewAllMarks, groupMemberId, groupIds } = await resolveMarksViewerScope(courseId, profileId, viewer);

    if (canViewAllMarks) {
      return await getMarksByCourseId(courseId, undefined, groupIds);
    }

    if (!groupMemberId) {
      return [];
    }

    return await getMarksByCourseId(courseId, groupMemberId);
  } catch (error) {
    throw new AppError(error instanceof Error ? error.message : 'Failed to get marks', ErrorCodes.INTERNAL_ERROR, 500);
  }
}

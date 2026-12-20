import {
  getStudentLockTargetByCourseId,
  getStudentLockTargetByCourseSlug,
  getStudentLockTargetById,
  getStudentLockTargetBySiteName,
  type StudentLockTarget
} from '@cio/db/queries/account';

import { AppError, ErrorCodes } from '@api/utils/errors';
import { ROLE } from '@cio/utils/constants';

export function isStudentLockActive(studentLockAt: string | null | undefined, now: Date = new Date()): boolean {
  if (!studentLockAt) return false;

  return new Date(studentLockAt).getTime() <= now.getTime();
}

function isTeamRole(roleId: number | undefined): boolean {
  return roleId === ROLE.ADMIN || roleId === ROLE.TUTOR;
}

/**
 * The single student-lock check. Throws a 403 `ORGANIZATION_STUDENT_LOCKED` when the academy's student lock date has
 * passed and the viewer is not an admin or tutor of it. A viewer with no role (an anonymous visitor) is treated as a
 * learner. The parent academy never has a lock date, so it always passes.
 */
export function assertStudentLockAllows(target: StudentLockTarget | null, roleId: number | undefined): void {
  if (!target || !isStudentLockActive(target.studentLockAt) || isTeamRole(roleId)) return;

  throw new AppError(
    'This academy is closed to students while the account is over its plan limits',
    ErrorCodes.ORGANIZATION_STUDENT_LOCKED,
    403
  );
}

export async function assertOrgOpenToViewer(orgId: string, roleId: number | undefined): Promise<void> {
  assertStudentLockAllows(await getStudentLockTargetById(orgId), roleId);
}

export async function assertSiteOpenToViewer(
  siteName: string,
  orgRoles: Record<string, number> | undefined
): Promise<void> {
  const target = await getStudentLockTargetBySiteName(siteName);

  assertStudentLockAllows(target, target ? orgRoles?.[target.id] : undefined);
}

export async function assertCourseSlugOpenToViewer(
  courseSlug: string,
  orgRoles: Record<string, number> | undefined
): Promise<void> {
  const target = await getStudentLockTargetByCourseSlug(courseSlug);

  assertStudentLockAllows(target, target ? orgRoles?.[target.id] : undefined);
}

export async function assertCourseOpenToViewerById(
  courseId: string,
  orgRoles: Record<string, number> | undefined
): Promise<void> {
  const target = await getStudentLockTargetByCourseId(courseId);

  assertStudentLockAllows(target, target ? orgRoles?.[target.id] : undefined);
}

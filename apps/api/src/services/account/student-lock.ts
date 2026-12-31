import {
  getStudentLockTargetByCohortId,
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

const LOCK_TARGET_CACHE_TTL_MS = 15_000;
const LOCK_TARGET_CACHE_MAX_ENTRIES = 5_000;

const lockTargetCache = new Map<string, { target: StudentLockTarget | null; expiresAt: number }>();

export function clearStudentLockTargetCache(): void {
  lockTargetCache.clear();
}

async function loadCachedLockTarget(
  key: string,
  load: () => Promise<StudentLockTarget | null>
): Promise<StudentLockTarget | null> {
  const cached = lockTargetCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.target;

  const target = await load();

  if (lockTargetCache.size >= LOCK_TARGET_CACHE_MAX_ENTRIES) lockTargetCache.clear();
  lockTargetCache.set(key, { target, expiresAt: Date.now() + LOCK_TARGET_CACHE_TTL_MS });

  return target;
}

export async function assertOrgOpenToViewer(orgId: string, roleId: number | undefined): Promise<void> {
  const target = await loadCachedLockTarget(`org:${orgId}`, () => getStudentLockTargetById(orgId));

  assertStudentLockAllows(target, roleId);
}

export async function assertCohortOpenToViewer(
  cohortId: string,
  orgRoles: Record<string, number> | undefined
): Promise<void> {
  const target = await loadCachedLockTarget(`cohort:${cohortId}`, () => getStudentLockTargetByCohortId(cohortId));

  assertStudentLockAllows(target, target ? orgRoles?.[target.id] : undefined);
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
  const target = await loadCachedLockTarget(`course:${courseId}`, () => getStudentLockTargetByCourseId(courseId));

  assertStudentLockAllows(target, target ? orgRoles?.[target.id] : undefined);
}

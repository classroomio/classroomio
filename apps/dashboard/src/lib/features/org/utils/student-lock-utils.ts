/**
 * Whether students of this academy are locked out: its `studentLockAt` timestamp is set and not in the future.
 * Anything that is not a parseable timestamp means the academy is open.
 */
export function isStudentLockActive(org: object | null | undefined, now: number = Date.now()): boolean {
  const lockAt = org && 'studentLockAt' in org ? org.studentLockAt : null;

  if (typeof lockAt !== 'string') return false;

  const lockTime = Date.parse(lockAt);

  return Number.isFinite(lockTime) && lockTime <= now;
}

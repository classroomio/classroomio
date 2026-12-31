import {
  clearStudentLocks,
  getAccountOwner,
  listAccountRootIdsWithChildren,
  listChildAcademies,
  setStudentLockWhereUnset
} from '@cio/db/queries/account';

import { getAppBaseUrl } from '@cio/core/config/dashboard-url';
import { getEffectiveOrgLimits } from '@cio/core/services/organization/effective-limits';
import { enqueueWorkerTemplateEmail } from '@cio/core/services/learning-path/template-email';

export const STUDENT_LOCK_GRACE_DAYS = 14;

const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

export type AccountLockResult = {
  rootId: string;
  excess: number;
  lockedAcademyIds: string[];
  newlyLockedAcademyIds: string[];
  clearedAcademyIds: string[];
  ownerNotified: boolean;
};

export type GraceCheckResult = {
  scanned: number;
  accountsOverLimit: number;
  marked: AccountLockResult[];
};

function formatLockDate(lockAt: Date): string {
  return lockAt.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

/**
 * Reconciles one account with its academy limit. When it has more academies than the effective 'academies' limit
 * allows, the most recently created excess child academies get a student lock date 14 days out (an existing date is
 * never moved) and the owner is emailed once, naming only the academies that were just marked. Admins and tutors keep
 * full access to every academy. Locks are cleared for any child outside the excess, so an upgrade, add-on or override
 * that brings the account back within its limit reopens every academy.
 */
export async function reconcileAccountAcademyLocks(rootId: string, now: Date = new Date()): Promise<AccountLockResult> {
  const effective = await getEffectiveOrgLimits(rootId);
  const children = await listChildAcademies(rootId);
  const academyLimit = effective.limits.academies.limit;
  const excess = Math.min(children.length, Math.max(0, children.length + 1 - academyLimit));
  const lockedChildren = children.slice(0, excess);
  const lockedAcademyIds = lockedChildren.map((child) => child.id);

  const clearedAcademyIds = await clearStudentLocks(rootId, lockedAcademyIds);

  const lockAt = new Date(now.getTime() + STUDENT_LOCK_GRACE_DAYS * DAY_IN_MILLISECONDS);
  const newlyLockedAcademyIds = await setStudentLockWhereUnset(lockedAcademyIds, lockAt);

  const result: AccountLockResult = {
    rootId,
    excess,
    lockedAcademyIds,
    newlyLockedAcademyIds,
    clearedAcademyIds,
    ownerNotified: false
  };

  if (newlyLockedAcademyIds.length === 0) return result;

  const rollBackNewLocks = async () => {
    const keptIds = lockedAcademyIds.filter((id) => !newlyLockedAcademyIds.includes(id));
    const rolledBackIds = await clearStudentLocks(rootId, keptIds);

    result.clearedAcademyIds = [...result.clearedAcademyIds, ...rolledBackIds];
    result.lockedAcademyIds = keptIds;
    result.newlyLockedAcademyIds = [];
  };

  try {
    const owner = await getAccountOwner(rootId);

    if (!owner) {
      await rollBackNewLocks();

      return result;
    }

    const newlyLocked = lockedChildren.filter((child) => newlyLockedAcademyIds.includes(child.id));
    const academyNames = newlyLocked.map((child) => child.name);
    const upgradeUrl = `${getAppBaseUrl()}/org/${owner.siteName ?? rootId}?upgrade=true`;
    const lockedIdsKey = newlyLockedAcademyIds.toSorted().join(',');
    const idempotencyKey = `academy-student-lock:${rootId}:${lockAt.toISOString()}:${lockedIdsKey}`;

    result.ownerNotified = await enqueueWorkerTemplateEmail('academyStudentLock', {
      to: owner.email,
      fields: { orgName: owner.orgName, academyNames, lockDate: formatLockDate(lockAt), upgradeUrl },
      idempotencyKey
    });
  } catch (error) {
    console.error(`Failed to notify the owner of account ${rootId} about academy student locks:`, error);
    await rollBackNewLocks();

    return result;
  }

  if (!result.ownerNotified) await rollBackNewLocks();

  return result;
}

/**
 * Daily check: every account with child academies is reconciled against its effective academy limit, so downgrades
 * start the student lock countdown and upgrades clear it.
 */
export async function runOrganizationGraceCheck(): Promise<GraceCheckResult> {
  const rootIds = await listAccountRootIdsWithChildren();
  const marked: AccountLockResult[] = [];

  for (const rootId of rootIds) {
    try {
      const result = await reconcileAccountAcademyLocks(rootId);

      if (result.excess > 0 || result.clearedAcademyIds.length > 0) {
        marked.push(result);
      }
    } catch (error) {
      console.error(`Academy lock reconcile failed for account ${rootId}:`, error);
    }
  }

  const accountsOverLimit = marked.filter((result) => result.excess > 0).length;

  return { scanned: rootIds.length, accountsOverLimit, marked };
}

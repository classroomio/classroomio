import { type DbOrTxClient, db } from '@cio/db/drizzle';
import {
  type StudentSeatCandidate,
  countAccountStudents,
  countNewAccountStudents,
  getStudentSeatCandidateStatuses,
  listAccountOrgIdsFor,
  lockAccountRoot
} from '@cio/db/queries/limits';
import { isPaymentBlocked } from '@cio/utils/plans';

import { env } from '../../config/env';
import { capturePlanLimitReached } from '../posthog';
import { getEffectiveOrgLimits, getStudentSeatState } from './effective-limits';

export type { StudentSeatCandidate };

export class StudentCapacityError extends Error {
  readonly code = 'UPGRADE_REQUIRED';

  constructor(message: string) {
    super(message);
    this.name = 'StudentCapacityError';
  }
}

/**
 * How many more students the org can take, or `Infinity` when unlimited. The counterpart to
 * `checkStudentCapacity` for callers that must partially succeed: an import of 900 learners with 300 seats left
 * should add 300 and report the rest, not reject the file.
 */
export async function getRemainingStudentSeats(orgId: string, dbClient: DbOrTxClient = db): Promise<number> {
  if (env.PUBLIC_IS_SELFHOSTED === 'true') return Number.POSITIVE_INFINITY;

  const { plan, limit, used } = await getStudentSeatState(orgId, dbClient);

  if (isPaymentBlocked(plan)) return 0;

  if (!Number.isFinite(limit)) return Number.POSITIVE_INFINITY;

  return Math.max(0, limit - used);
}

export type StudentCapacityCheck = {
  planName: string | null | undefined;
  limit: number;
  currentCount: number;
  newCount: number;
};

/**
 * The seats an addition asks for: the people being added, or a plain count for a caller that cannot name them. People
 * who already hold a learner seat anywhere in the account take no new seat, and two candidates who are the same person
 * take one.
 */
export type StudentSeatRequest = number | StudentSeatCandidate[];

export function isEmptyStudentSeatRequest(request: StudentSeatRequest): boolean {
  return typeof request === 'number' ? request <= 0 : request.length === 0;
}

/** The account's current learner count and how many people in `request` are new to it. */
export async function countStudentSeatRequest(
  accountOrgIds: string[],
  request: StudentSeatRequest,
  dbClient: DbOrTxClient
): Promise<{ currentCount: number; newStudents: number }> {
  if (typeof request !== 'number') return countNewAccountStudents(accountOrgIds, request, dbClient);

  const currentCount = await countAccountStudents(accountOrgIds, dbClient);

  return { currentCount, newStudents: request };
}

/**
 * Locks the account root and throws `StudentCapacityError` when the plan's payment is blocked or the people in
 * `request` who are new to the account would go over its student limit. Returns null when there is no limit to check
 * or nobody new to count.
 */
export async function checkStudentCapacity(
  orgId: string,
  request: StudentSeatRequest,
  dbClient: DbOrTxClient = db
): Promise<StudentCapacityCheck | null> {
  if (isEmptyStudentSeatRequest(request)) return null;
  if (env.PUBLIC_IS_SELFHOSTED === 'true') return null;

  await lockAccountRoot(orgId, dbClient);

  const effective = await getEffectiveOrgLimits(orgId, dbClient);
  const activePlan = effective.plan;
  const paymentBlocked = isPaymentBlocked(activePlan);
  const limit = effective.limits.students.limit;

  if (!paymentBlocked && !Number.isFinite(limit)) return null;

  const { currentCount, newStudents } = await countStudentSeatRequest(effective.accountOrgIds, request, dbClient);

  if (newStudents <= 0) return null;

  if (paymentBlocked) {
    throw new StudentCapacityError('This organization is not accepting new students right now');
  }

  const newCount = currentCount + newStudents;

  if (newCount > limit) {
    capturePlanLimitReached({
      orgId,
      limitType: 'students',
      plan: activePlan?.planName,
      limit,
      current: currentCount,
      blocked: true
    });

    throw new StudentCapacityError(`This organization has reached its ${limit}-student limit`);
  }

  return { planName: activePlan?.planName, limit, currentCount, newCount };
}

/**
 * Which candidates already hold a learner seat somewhere in the account, in candidate order. Lets a partial import
 * spend its remaining seats only on people who are new to the account.
 */
export async function findCountedStudentCandidates(
  orgId: string,
  candidates: StudentSeatCandidate[],
  dbClient: DbOrTxClient = db
): Promise<boolean[]> {
  if (candidates.length === 0) return [];

  const accountOrgIds = await listAccountOrgIdsFor(orgId, dbClient);
  const { statuses } = await getStudentSeatCandidateStatuses(accountOrgIds, candidates, dbClient);

  return statuses.map((status) => status.counted);
}

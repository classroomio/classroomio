import { AppError, ErrorCodes } from '@api/utils/errors';
import {
  getCrossedStudentMilestone,
  notifyStudentMilestone,
  type StudentMilestoneNotification
} from '@cio/core/services/organization/student-milestone';
import { isPaymentBlocked } from '@cio/utils/plans';
import { getStudentSeatState } from '@cio/core/services/organization/effective-limits';
import { env } from '@cio/core/config/env';
import { capturePlanLimitReached } from '@cio/core/services/posthog';
import {
  type StudentCapacityCheck,
  StudentCapacityError,
  checkStudentCapacity
} from '@cio/core/services/organization/student-capacity';
import { type DbOrTxClient, db } from '@cio/db/drizzle';
import { getActiveOrganizationPlan } from '@cio/db/queries/organization';

export { notifyStudentMilestone };
export type { StudentMilestoneNotification };

/**
 * How many more students the org can take, or `Infinity` when unlimited.
 *
 * The counterpart to `assertStudentCapacityOrThrow` for callers that must
 * partially succeed: an import of 900 learners with 300 seats left should add
 * 300 and report the rest, not reject the file.
 */
export async function getRemainingStudentSeats(orgId: string, dbClient: DbOrTxClient = db): Promise<number> {
  if (env.PUBLIC_IS_SELFHOSTED === 'true') return Number.POSITIVE_INFINITY;

  const activePlan = await getActiveOrganizationPlan(orgId, dbClient);

  if (isPaymentBlocked(activePlan)) return 0;

  const { limit, used } = await getStudentSeatState(orgId, dbClient);

  if (!Number.isFinite(limit)) return Number.POSITIVE_INFINITY;

  return Math.max(0, limit - used);
}

/**
 * Throws `UPGRADE_REQUIRED` when adding `additionalStudents` new student-role
 * members would push the org past its plan's student limit, or when the plan's
 * payment has been failing past the block date. Self-hosted orgs and plans with
 * an unlimited allowance are exempt from the limit.
 *
 * When the addition is allowed and crosses a milestone (50% or the limit), it
 * fires a one-time admin email (fire-and-forget). Blocked attempts do NOT email.
 */
export async function assertStudentCapacityOrThrow(
  orgId: string,
  additionalStudents: number,
  dbClient: DbOrTxClient = db,
  options: { deferNotification?: boolean } = {}
): Promise<StudentMilestoneNotification | null> {
  let check: StudentCapacityCheck | null;

  try {
    check = await checkStudentCapacity(orgId, additionalStudents, dbClient);
  } catch (error) {
    if (error instanceof StudentCapacityError) {
      throw new AppError(error.message, ErrorCodes.UPGRADE_REQUIRED, 403, 'students');
    }

    throw error;
  }

  if (!check) return null;

  const notification = buildStudentMilestoneNotification(orgId, check);

  if (notification && !options.deferNotification) {
    notifyStudentMilestone(notification).catch((error) => {
      console.error('notifyStudentMilestone error:', error);
    });
  }

  return notification;
}

/**
 * Converts a seat check into the deferred admin milestone email, if a 50%-of-limit
 * or at-limit milestone was crossed. Lets identity-binding accept paths build the
 * same notification from the check the binding already ran.
 */
export function buildStudentMilestoneNotification(
  orgId: string,
  check: StudentCapacityCheck | null
): StudentMilestoneNotification | null {
  if (!check) return null;

  const { planName, limit, currentCount, newCount } = check;
  const notification = getCrossedStudentMilestone(orgId, currentCount, newCount, limit);

  if (notification?.milestone === 'reached') {
    capturePlanLimitReached({
      orgId,
      limitType: 'students',
      plan: planName,
      limit,
      current: newCount,
      blocked: false
    });
  }

  return notification;
}

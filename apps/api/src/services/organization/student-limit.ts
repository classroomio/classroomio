import { AppError, ErrorCodes } from '@api/utils/errors';
import {
  getCrossedStudentMilestone,
  notifyStudentMilestone,
  type StudentMilestoneNotification
} from '@cio/core/services/organization/student-milestone';
import { capturePlanLimitReached } from '@cio/core/services/posthog';
import {
  type StudentCapacityCheck,
  StudentCapacityError,
  type StudentSeatRequest,
  checkStudentCapacity,
  findCountedStudentCandidates,
  getRemainingStudentSeats
} from '@cio/core/services/organization/student-capacity';
import { type DbOrTxClient, db } from '@cio/db/drizzle';

export { findCountedStudentCandidates, getRemainingStudentSeats, notifyStudentMilestone };
export type { StudentMilestoneNotification, StudentSeatRequest };

/**
 * Throws `UPGRADE_REQUIRED` when the people in `request` who are new to the
 * account would push it past its plan's student limit, or when the plan's
 * payment has been failing past the block date. People who already hold a
 * learner seat anywhere in the account take no new seat. Self-hosted orgs and
 * plans with an unlimited allowance are exempt from the limit.
 *
 * When the addition is allowed and crosses a milestone (50% or the limit), it
 * fires a one-time admin email (fire-and-forget). Blocked attempts do NOT email.
 */
export async function assertStudentCapacityOrThrow(
  orgId: string,
  request: StudentSeatRequest,
  dbClient: DbOrTxClient = db,
  options: { deferNotification?: boolean } = {}
): Promise<StudentMilestoneNotification | null> {
  let check: StudentCapacityCheck | null;

  try {
    check = await checkStudentCapacity(orgId, request, dbClient);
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

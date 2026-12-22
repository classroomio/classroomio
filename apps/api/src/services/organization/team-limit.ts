import { AppError, ErrorCodes } from '@api/utils/errors';
import { env } from '@cio/core/config/env';
import { getEffectiveOrgLimits } from '@cio/core/services/organization/effective-limits';
import { type DbOrTxClient, db } from '@cio/db/drizzle';
import {
  countAccountTeamSeats,
  holdsAccountTeamSeat,
  listAccountOrgIdsFor,
  lockAccountRoot
} from '@cio/db/queries/limits';

/** Whether this person already holds an admin or tutor seat in the account, so joining another academy adds none. */
export async function accountAlreadyHoldsTeamSeat(
  orgId: string,
  person: { profileId: string; email: string },
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  const accountOrgIds = await listAccountOrgIdsFor(orgId, dbClient);

  return holdsAccountTeamSeat(accountOrgIds, person, dbClient);
}

export type TeamMemberCapacityOptions = {
  includePendingInvites?: boolean;
};

/**
 * Throws `UPGRADE_REQUIRED` when adding `additionalTeamMembers` admin/tutor seats would push the account past its
 * team-member limit. Seats are counted once per person across the parent organization and its academies. Locks the
 * account root, so callers that create the seat in the same transaction cannot race another invite past the limit.
 */
export async function assertTeamMemberCapacityOrThrow(
  orgId: string,
  additionalTeamMembers: number,
  dbClient: DbOrTxClient = db,
  options: TeamMemberCapacityOptions = {}
): Promise<void> {
  if (additionalTeamMembers <= 0) return;
  if (env.PUBLIC_IS_SELFHOSTED === 'true') return;

  await lockAccountRoot(orgId, dbClient);

  const effective = await getEffectiveOrgLimits(orgId, dbClient);
  const limit = effective.limits.teamMembers.limit;

  if (!Number.isFinite(limit)) return;

  const seats = await countAccountTeamSeats(
    effective.accountOrgIds,
    { includePendingInvites: options.includePendingInvites },
    dbClient
  );

  if (seats + additionalTeamMembers > limit) {
    throw new AppError(
      limit <= 1 ? 'Team members require a paid plan' : `This organization has reached its ${limit}-member team limit`,
      ErrorCodes.UPGRADE_REQUIRED,
      403,
      'teamMembers'
    );
  }
}

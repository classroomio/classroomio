import { AppError, ErrorCodes } from '@api/utils/errors';
import { env } from '@cio/core/config/env';
import { type DbOrTxClient, db } from '@cio/db/drizzle';
import {
  countActiveTeamMembers,
  countPendingTeamMemberInvites,
  getActiveOrganizationPlan,
  lockOrganizationForUpdate
} from '@cio/db/queries/organization';
import { getTeamMemberLimit } from '@cio/utils/plans';

export type TeamMemberCapacityOptions = {
  includePendingInvites?: boolean;
};

/**
 * Throws `UPGRADE_REQUIRED` when adding `additionalTeamMembers` admin/tutor seats
 * would push the org past its plan's team-member limit. Locks the org row so two
 * concurrent invites cannot both slip under the limit.
 */
export async function assertTeamMemberCapacityOrThrow(
  orgId: string,
  additionalTeamMembers: number,
  dbClient: DbOrTxClient = db,
  options: TeamMemberCapacityOptions = {}
): Promise<void> {
  if (additionalTeamMembers <= 0) return;
  if (env.PUBLIC_IS_SELFHOSTED === 'true') return;

  await lockOrganizationForUpdate(orgId, dbClient);

  const activePlan = await getActiveOrganizationPlan(orgId, dbClient);
  const limit = getTeamMemberLimit(activePlan?.planName);

  if (!Number.isFinite(limit)) return;

  const members = await countActiveTeamMembers(orgId, dbClient);
  const pending = options.includePendingInvites === false ? 0 : await countPendingTeamMemberInvites(orgId, dbClient);
  const next = members + pending + additionalTeamMembers;

  if (next > limit) {
    throw new AppError(
      limit <= 1 ? 'Team members require a paid plan' : `This organization has reached its ${limit}-member team limit`,
      ErrorCodes.UPGRADE_REQUIRED,
      403
    );
  }
}

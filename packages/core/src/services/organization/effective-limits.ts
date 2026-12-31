import { type DbOrTxClient, db } from '@cio/db/drizzle';
import type { TOrganizationPlan } from '@cio/db/types';
import { getActiveOrganizationPlan } from '@cio/db/queries/organization';
import { countAccountStudents, listActiveLimitGrants, listAccountOrgIdsFor } from '@cio/db/queries/limits';
import {
  PLAN_LIMIT_RESOURCES,
  computeEffectiveLimit,
  type EffectiveLimitBreakdown,
  type PlanLimitResource
} from '@cio/utils/plans';

export type EffectiveOrgLimits = {
  plan: TOrganizationPlan | null;
  planName: string | null;
  accountRootId: string;
  accountOrgIds: string[];
  limits: Record<PlanLimitResource, EffectiveLimitBreakdown>;
};

/**
 * Every limit of an organization's account in one read: the plan's limit plus active add-ons plus active overrides,
 * resolved on the account root so a child academy sees what its parent holds. This is the only function limit
 * checks call to learn a limit.
 */
export async function getEffectiveOrgLimits(orgId: string, dbClient: DbOrTxClient = db): Promise<EffectiveOrgLimits> {
  const accountOrgIds = await listAccountOrgIdsFor(orgId, dbClient);
  const accountRootId = accountOrgIds[0] ?? orgId;
  const [plan, grants] = await Promise.all([
    getActiveOrganizationPlan(accountRootId, dbClient),
    listActiveLimitGrants(accountRootId, dbClient)
  ]);
  const planName = plan?.planName ?? null;

  const limits = Object.fromEntries(
    PLAN_LIMIT_RESOURCES.map((resource) => [
      resource,
      computeEffectiveLimit(resource, planName, grants.addons, grants.overrides)
    ])
  ) as Record<PlanLimitResource, EffectiveLimitBreakdown>;

  return { plan, planName, accountRootId, accountOrgIds, limits };
}

export type StudentSeatState = {
  plan: TOrganizationPlan | null;
  planName: string | null;
  limit: number;
  used: number;
};

/** Pooled learner seats for the account: the effective student limit and every seat held across its academies. */
export async function getStudentSeatState(orgId: string, dbClient: DbOrTxClient = db): Promise<StudentSeatState> {
  const effective = await getEffectiveOrgLimits(orgId, dbClient);
  const used = await countAccountStudents(effective.accountOrgIds, dbClient);

  return { plan: effective.plan, planName: effective.planName, limit: effective.limits.students.limit, used };
}

import { PLAN } from './constants';
import { getNextUpgradePlan } from './entitlements';
import { PLAN_LIMIT_RESOURCES, getPlanLimit, type PlanLimitResource } from './limits';

export type LimitGrant = {
  limitKey: string;
  amount: number;
};

export type EffectiveLimitBreakdown = {
  planLimit: number;
  addonAmount: number;
  overrideAmount: number;
  limit: number;
};

export function isPlanLimitResource(value: string): value is PlanLimitResource {
  return (PLAN_LIMIT_RESOURCES as readonly string[]).includes(value);
}

function sumGrants(grants: readonly LimitGrant[], resource: PlanLimitResource): number {
  return grants.reduce((total, grant) => {
    if (grant.limitKey !== resource || !Number.isFinite(grant.amount) || grant.amount <= 0) return total;

    return total + grant.amount;
  }, 0);
}

/**
 * The one place a limit is computed: the plan's own limit plus the amount of every active Polar add-on and every
 * active entitlement override for the same resource. An unlimited plan limit stays unlimited.
 */
export function computeEffectiveLimit(
  resource: PlanLimitResource,
  planName: string | null | undefined,
  addonGrants: readonly LimitGrant[],
  overrideGrants: readonly LimitGrant[]
): EffectiveLimitBreakdown {
  const planLimit = getPlanLimit(resource, planName);
  const addonAmount = sumGrants(addonGrants, resource);
  const overrideAmount = sumGrants(overrideGrants, resource);

  return { planLimit, addonAmount, overrideAmount, limit: planLimit + addonAmount + overrideAmount };
}

export type LimitReachedAction = 'upgrade' | 'buy_extra_organization' | 'contact_sales';

/**
 * The action a "limit reached" prompt offers: the extra-organization add-on when the plan already allows several
 * academies, an upgrade while a paid plan above the current one exists, sales otherwise.
 */
export function getLimitReachedAction(
  resource: PlanLimitResource,
  planName: string | null | undefined
): LimitReachedAction {
  if (resource === 'academies' && getPlanLimit('academies', planName) > 1) return 'buy_extra_organization';
  if (planName === PLAN.EARLY_ADOPTER || getNextUpgradePlan(planName)) return 'upgrade';

  return 'contact_sales';
}

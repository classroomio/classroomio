import { ROLE } from '@cio/utils/constants';
import { getActiveOrgPlan, type OrgPlanLike } from '@cio/utils/plans';
import type { BillingPortalAccess, PlanChangeAccess } from './types';

type BillingPortalOrganization = {
  id: string;
  roleId?: number | null;
  plans?: Array<
    OrgPlanLike & {
      customerId?: string | null;
      customer_id?: string | null;
      provider?: string | null;
      subscriptionId?: string | null;
    }
  > | null;
};

function findAdminOrganization(organizations: BillingPortalOrganization[], orgId: string | null) {
  const organization = orgId ? organizations.find((candidate) => candidate.id === orgId) : undefined;

  return organization?.roleId === ROLE.ADMIN ? organization : null;
}

/**
 * Decides whether the signed-in user may open the billing portal for `orgId`,
 * using their own memberships. Only org admins are allowed.
 */
export function resolveBillingPortalAccess(
  organizations: BillingPortalOrganization[],
  orgId: string | null
): BillingPortalAccess {
  const organization = findAdminOrganization(organizations, orgId);
  if (!organization) {
    return { status: 'forbidden' };
  }

  const activePlan = getActiveOrgPlan(organization.plans);
  const customerId = activePlan?.customerId ?? activePlan?.customer_id;
  if (!customerId) {
    return { status: 'no-customer' };
  }

  return { status: 'allowed', customerId };
}

/**
 * Decides whether the signed-in user may move `orgId`'s Polar subscription to another product, using their own
 * memberships. Only org admins of an org whose active plan is a Polar subscription are allowed.
 */
export function resolvePlanChangeAccess(
  organizations: BillingPortalOrganization[],
  orgId: string | null
): PlanChangeAccess {
  const organization = findAdminOrganization(organizations, orgId);
  if (!organization) {
    return { status: 'forbidden' };
  }

  const activePlan = getActiveOrgPlan(organization.plans);
  if (activePlan?.provider !== 'polar' || !activePlan.subscriptionId) {
    return { status: 'no-subscription' };
  }

  return { status: 'allowed', subscriptionId: activePlan.subscriptionId, planName: activePlan.planName ?? null };
}

import { PLAN, type BillingInterval } from '@cio/utils/plans';

export type UpgradePlanCard = {
  CTA: {
    DASHBOARD_LINK?: string;
    IS_DISABLED: boolean;
    PRODUCT_ID?: string;
    PRODUCT_ID_YEARLY?: string;
  };
};

export type UpgradeOrgContext = {
  currentPlanName: string | null;
  hasPolarSubscription: boolean;
  isAdmin: boolean;
  isSecondaryOrganization: boolean;
};

export type UpgradePlanAction =
  | { kind: 'current' }
  | { kind: 'contact'; link: string }
  | { kind: 'unavailable' }
  | { kind: 'admin_only' }
  | { kind: 'checkout'; productId: string }
  | { kind: 'change'; productId: string };

export function getPlanProductId(plan: UpgradePlanCard, interval: BillingInterval): string | null {
  const productId = interval === 'yearly' ? plan.CTA.PRODUCT_ID_YEARLY : plan.CTA.PRODUCT_ID;

  return productId || null;
}

/**
 * What a plan card's button does for this org. Orgs that already pay through Polar change their subscription
 * instead of buying a second one; plans without a Polar product cannot be bought yet.
 */
export function getUpgradePlanAction(
  planName: string,
  plan: UpgradePlanCard,
  interval: BillingInterval,
  org: UpgradeOrgContext
): UpgradePlanAction {
  if (planName === org.currentPlanName) return { kind: 'current' };

  const hasProduct = Boolean(plan.CTA.PRODUCT_ID || plan.CTA.PRODUCT_ID_YEARLY);

  if (!hasProduct && plan.CTA.DASHBOARD_LINK) return { kind: 'contact', link: plan.CTA.DASHBOARD_LINK };

  const productId = getPlanProductId(plan, interval);

  if (plan.CTA.IS_DISABLED || !productId || org.isSecondaryOrganization) return { kind: 'unavailable' };

  if (!org.hasPolarSubscription) return { kind: 'checkout', productId };

  if (!org.isAdmin) return { kind: 'admin_only' };

  return { kind: 'change', productId };
}

/** Early Adopter orgs confirm before leaving their plan, because its benefits end on switching. */
export function needsEarlyAdopterSwitchConfirmation(
  action: UpgradePlanAction,
  currentPlanName: string | null
): boolean {
  return currentPlanName === PLAN.EARLY_ADOPTER && (action.kind === 'checkout' || action.kind === 'change');
}

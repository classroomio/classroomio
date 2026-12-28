import { PLAN, PURCHASABLE_PLAN_NAMES, type BillingInterval } from '@cio/utils/plans';

import { isPlanDowngrade } from './plan-downgrade-utils';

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
  | { kind: 'downgrade' }
  | { kind: 'checkout'; productId: string }
  | { kind: 'change'; productId: string };

export const UPGRADE_CONFIRMATION_POLL_MS = 3000;
export const UPGRADE_CONFIRMATION_MAX_POLLS = 20;
export const UPGRADE_CONFIRMATION_SLOW_POLL_MS = 30000;

/**
 * Milliseconds before the post-checkout confirmation refetches the account again. The purchased plan arrives by
 * webhook, so the confirmation polls quickly for about a minute, then keeps checking at a slower pace so a late webhook
 * still confirms the plan instead of leaving the modal waiting for the next periodic account refresh.
 */
export function getUpgradeConfirmationPollDelay(pollsDone: number): number {
  return pollsDone < UPGRADE_CONFIRMATION_MAX_POLLS ? UPGRADE_CONFIRMATION_POLL_MS : UPGRADE_CONFIRMATION_SLOW_POLL_MS;
}

export function getPlanProductId(plan: UpgradePlanCard, interval: BillingInterval): string | null {
  const productId = interval === 'yearly' ? plan.CTA.PRODUCT_ID_YEARLY : plan.CTA.PRODUCT_ID;

  return productId || null;
}

/**
 * The billing interval the plan cards open on. Orgs that already pay through Polar open on monthly, because switching
 * plans there charges them at once, with no checkout to review the interval in.
 */
export function getDefaultBillingInterval(hasPolarSubscription: boolean): BillingInterval {
  return hasPolarSubscription ? 'monthly' : 'yearly';
}

/**
 * What a plan card's button does for this org. Orgs that already pay through Polar change their subscription
 * instead of buying a second one; plans without a Polar product cannot be bought yet. A plan below the current one is
 * a downgrade, made in the billing portal or by support, never a checkout or an in-app plan change. Free has its own
 * downgrade path (`getDowngradePath`), so its card is never bought here.
 */
export function getUpgradePlanAction(
  planName: string,
  plan: UpgradePlanCard,
  interval: BillingInterval,
  org: UpgradeOrgContext
): UpgradePlanAction {
  if (planName === org.currentPlanName) return { kind: 'current' };

  if (planName !== PLAN.BASIC && isPlanDowngrade(org.currentPlanName, planName)) {
    if (org.isSecondaryOrganization) return { kind: 'unavailable' };
    if (!org.isAdmin) return { kind: 'admin_only' };

    return { kind: 'downgrade' };
  }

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

export type UpgradeConfirmationState = {
  hasOrg: boolean;
  isConfirming: boolean;
  isModalOpen: boolean;
  alreadyCelebrated: boolean;
  currentPlanName: string | null;
  requestedPlan: string | null;
};

/** True once, while a checkout confirmation is pending and the org has landed on a purchasable (and requested) plan. */
export function isUpgradeConfirmed(state: UpgradeConfirmationState): boolean {
  if (state.alreadyCelebrated) return false;
  if (!state.hasOrg || !state.isConfirming || !state.isModalOpen) return false;
  if (!(PURCHASABLE_PLAN_NAMES as readonly string[]).includes(state.currentPlanName ?? '')) return false;

  return state.requestedPlan === null || state.requestedPlan === state.currentPlanName;
}

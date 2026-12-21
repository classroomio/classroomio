import { ROLE } from '@cio/utils/constants';
import {
  EXTRA_STORAGE_ADDON_PRODUCT_ID,
  canBuyExtraStorage,
  getActiveOrgPlan,
  getPlanLimit,
  type OrgPlanLike
} from '@cio/utils/plans';
import type {
  AddonCheckoutAccess,
  AddonCheckoutKey,
  BillingPortalAccess,
  PlanChangeAccess,
  SubscribeAccess,
  TranscriptionCheckoutAccess
} from './types';

type BillingPortalOrganization = {
  id: string;
  siteName?: string | null;
  parentOrganizationId?: string | null;
  memberId?: number | null;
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

/**
 * Decides whether the signed-in user may open a new plan checkout for `orgId`: only org admins of a primary
 * organization that has no Polar subscription yet. An org that already subscribes changes plan instead, so a stale
 * page can never start a second subscription.
 */
export function resolveSubscribeAccess(
  organizations: BillingPortalOrganization[],
  orgId: string | null
): SubscribeAccess {
  const organization = findAdminOrganization(organizations, orgId);
  if (!organization?.siteName || !organization.memberId) {
    return { status: 'forbidden' };
  }

  if (organization.parentOrganizationId) {
    return { status: 'not-eligible' };
  }

  const activePlan = getActiveOrgPlan(organization.plans);
  if (activePlan?.provider === 'polar' && activePlan.subscriptionId) {
    return { status: 'has-subscription' };
  }

  return { status: 'allowed', orgId: organization.id, orgSlug: organization.siteName, memberId: organization.memberId };
}

/**
 * Decides whether the signed-in user may buy the extra-organization add-on for `orgId`: only org admins, and only
 * on a paid plan that already allows several academies, because a plan limited to one academy cannot host the add-on.
 */
export function resolveAddonCheckoutAccess(
  organizations: BillingPortalOrganization[],
  orgId: string | null
): AddonCheckoutAccess {
  const organization = findAdminOrganization(organizations, orgId);
  if (!organization) {
    return { status: 'forbidden' };
  }

  const activePlan = getActiveOrgPlan(organization.plans);
  const allowsSeveralAcademies = getPlanLimit('academies', activePlan?.planName) > 1;
  if (!allowsSeveralAcademies || !organization.siteName || !organization.memberId) {
    return { status: 'not-eligible' };
  }

  return { status: 'allowed', orgId: organization.id, orgSlug: organization.siteName, memberId: organization.memberId };
}

/**
 * Decides whether the signed-in user may buy the extra-storage add-on for `orgId`: only admins of a primary
 * organization whose active plan is Starter, Growth or Scale, because storage is pooled on the account's primary.
 */
export function resolveExtraStorageCheckoutAccess(
  organizations: BillingPortalOrganization[],
  orgId: string | null
): AddonCheckoutAccess {
  const organization = findAdminOrganization(organizations, orgId);
  if (!organization) {
    return { status: 'forbidden' };
  }

  const activePlan = getActiveOrgPlan(organization.plans);
  const isPrimary = !organization.parentOrganizationId;
  if (!isPrimary || !canBuyExtraStorage(activePlan?.planName) || !organization.siteName || !organization.memberId) {
    return { status: 'not-eligible' };
  }

  return { status: 'allowed', orgId: organization.id, orgSlug: organization.siteName, memberId: organization.memberId };
}

/**
 * Decides whether the signed-in user may buy transcription minutes for `orgId`: only org admins, and only when the
 * account's plan sells minutes. `canBuyMinutes` comes from the API, which knows the account's effective plan.
 */
export function resolveTranscriptionCheckoutAccess(
  organizations: BillingPortalOrganization[],
  orgId: string | null,
  canBuyMinutes: boolean
): TranscriptionCheckoutAccess {
  const organization = findAdminOrganization(organizations, orgId);
  if (!organization?.siteName) {
    return { status: 'forbidden' };
  }

  if (!canBuyMinutes) {
    return { status: 'not-eligible' };
  }

  return { status: 'allowed', orgId: organization.id, orgSlug: organization.siteName };
}

/** Checkout URL for a transcription minute pack, returning the buyer to `returnTo` once Polar is done. */
export function buildTranscriptionCheckoutUrl(packId: string, orgId: string, returnTo: string, origin: string): string {
  const checkoutUrl = new URL('/api/polar/buy-transcription-minutes', origin);

  checkoutUrl.searchParams.set('orgId', orgId);
  checkoutUrl.searchParams.set('pack', packId);
  checkoutUrl.searchParams.set('returnTo', returnTo);

  return checkoutUrl.toString();
}

/** Checkout URL for an add-on, returning the buyer to `returnTo` once Polar is done. */
export function buildAddonCheckoutUrl(
  addon: AddonCheckoutKey,
  orgId: string,
  returnTo: string,
  origin: string
): string {
  const checkoutUrl = new URL('/api/polar/addon', origin);

  checkoutUrl.searchParams.set('orgId', orgId);
  checkoutUrl.searchParams.set('addon', addon);
  checkoutUrl.searchParams.set('returnTo', returnTo);

  return checkoutUrl.toString();
}

/** URL of the Polar billing portal route for `orgId`, which signs the admin into Polar's customer portal. */
export function buildPolarPortalUrl(orgId: string, origin: string): string {
  const portalUrl = new URL('/api/polar/portal', origin);

  portalUrl.searchParams.set('orgId', orgId);

  return portalUrl.toString();
}

export type ExtraStoragePurchaseContext = {
  isAdmin: boolean;
  isSecondaryOrganization: boolean;
  planName: string | null | undefined;
};

/** Whether the viewer can start the extra-storage checkout: a primary-org admin on a plan that sells it, with the add-on configured. */
export function canPurchaseExtraStorage({
  isAdmin,
  isSecondaryOrganization,
  planName
}: ExtraStoragePurchaseContext): boolean {
  return isAdmin && !isSecondaryOrganization && canBuyExtraStorage(planName) && Boolean(EXTRA_STORAGE_ADDON_PRODUCT_ID);
}

/** Sends the browser to the add-on checkout for `orgId`, returning to the current page afterwards. */
export function startAddonCheckout(addon: AddonCheckoutKey, orgId: string) {
  const returnTo = `${window.location.pathname}${window.location.search}`;

  window.location.href = buildAddonCheckoutUrl(addon, orgId, returnTo, window.location.origin);
}

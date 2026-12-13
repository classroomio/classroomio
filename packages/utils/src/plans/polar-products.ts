export type BillingInterval = 'monthly' | 'yearly';

export type PolarSubscriptionPlan = 'EARLY_ADOPTER' | 'STARTER' | 'GROWTH' | 'SCALE';

export type PurchasablePlan = Exclude<PolarSubscriptionPlan, 'EARLY_ADOPTER'>;

export type PolarProductIds = Record<BillingInterval, string>;

export type PolarProductPlan = {
  plan: PolarSubscriptionPlan;
  interval: BillingInterval;
};

/** Polar products for the current plans. An empty ID means the plan cannot be bought yet. */
export const POLAR_PRODUCT_IDS: Record<PurchasablePlan, PolarProductIds> = {
  STARTER: { monthly: '', yearly: '' },
  GROWTH: { monthly: '', yearly: '' },
  SCALE: { monthly: '', yearly: '' }
};

/** Early Adopter products. Existing subscriptions keep renewing on them; nobody can buy them anymore. */
export const LEGACY_POLAR_PRODUCT_IDS: Record<'EARLY_ADOPTER', PolarProductIds> = {
  EARLY_ADOPTER: {
    monthly: '1e11ad75-c422-41c1-a541-0e989281276c',
    yearly: 'a84d3a82-3259-4300-b2bf-dccb7bd7814c'
  }
};

/** Maps every non-empty product ID in `productIds` to its plan and billing interval. */
export function buildPolarProductPlanMap(
  productIds: Partial<Record<PolarSubscriptionPlan, PolarProductIds>>
): Map<string, PolarProductPlan> {
  const productPlans = new Map<string, PolarProductPlan>();

  for (const [plan, ids] of Object.entries(productIds) as [PolarSubscriptionPlan, PolarProductIds][]) {
    if (ids.monthly) productPlans.set(ids.monthly, { plan, interval: 'monthly' });
    if (ids.yearly) productPlans.set(ids.yearly, { plan, interval: 'yearly' });
  }

  return productPlans;
}

const PURCHASABLE_PRODUCT_PLANS = buildPolarProductPlanMap(POLAR_PRODUCT_IDS);

const ALL_PRODUCT_PLANS = buildPolarProductPlanMap({ ...LEGACY_POLAR_PRODUCT_IDS, ...POLAR_PRODUCT_IDS });

/** Product IDs a new checkout may use. Empty until the Polar products for the current plans exist. */
export const SUBSCRIPTION_PRODUCT_IDS: ReadonlySet<string> = new Set(PURCHASABLE_PRODUCT_PLANS.keys());

/** Plan and interval a Polar product bills for, including legacy Early Adopter products; null when unknown. */
export function getPlanForPolarProductId(productId: string | null | undefined): PolarProductPlan | null {
  if (!productId) return null;

  return ALL_PRODUCT_PLANS.get(productId) ?? null;
}

export function isPurchasableProductId(productId: string | null | undefined): productId is string {
  return typeof productId === 'string' && SUBSCRIPTION_PRODUCT_IDS.has(productId);
}

/** Checkout product for a plan and interval, or null while that plan has no Polar product. */
export function getPolarProductId(plan: string, interval: BillingInterval): string | null {
  const productIds: PolarProductIds | undefined = POLAR_PRODUCT_IDS[plan as PurchasablePlan];

  return productIds?.[interval] || null;
}

export const EXTRA_ORGANIZATION_ADDON = {
  FEATURE: 'academies',
  AMOUNT: 1,
  MONTHLY_PRICE_USD: 29,
  METADATA_FEATURE_KEY: 'feature',
  METADATA_AMOUNT_KEY: 'amount'
} as const;

/** Polar product for the extra-organization add-on. Monthly only; empty until the product exists. */
export const EXTRA_ORGANIZATION_ADDON_PRODUCT_ID = '';

export type AddonProductGrant = {
  limitKey: string;
  amountPerUnit: number;
};

/**
 * Reads the limit an add-on product grants from its Polar metadata: `feature` names the limit and `amount` how much
 * one unit adds. Returns null for a product that carries neither, so unknown products never grant anything.
 */
export function readAddonProductGrant(metadata: Record<string, unknown> | null | undefined): AddonProductGrant | null {
  const limitKey = metadata?.[EXTRA_ORGANIZATION_ADDON.METADATA_FEATURE_KEY];
  const amount = Number(metadata?.[EXTRA_ORGANIZATION_ADDON.METADATA_AMOUNT_KEY]);

  if (typeof limitKey !== 'string' || !limitKey) return null;
  if (!Number.isInteger(amount) || amount <= 0) return null;

  return { limitKey, amountPerUnit: amount };
}

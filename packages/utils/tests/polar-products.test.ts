import { describe, expect, it } from 'vitest';

import {
  EXTRA_ORGANIZATION_ADDON_PRODUCT_ID,
  EXTRA_STORAGE_ADDON,
  EXTRA_STORAGE_ADDON_PRODUCT_ID,
  LEGACY_POLAR_PRODUCT_IDS,
  POLAR_PRODUCT_IDS,
  SUBSCRIPTION_PRODUCT_IDS,
  buildPolarProductPlanMap,
  getPlanForPolarProductId,
  getPolarProductId,
  isPurchasableProductId
} from '../src/plans/polar-products';

const EA_MONTHLY = '1e11ad75-c422-41c1-a541-0e989281276c';
const EA_YEARLY = 'a84d3a82-3259-4300-b2bf-dccb7bd7814c';

describe('polar products', () => {
  it('keeps the Early Adopter product IDs so renewals resolve', () => {
    expect(LEGACY_POLAR_PRODUCT_IDS.EARLY_ADOPTER).toEqual({ monthly: EA_MONTHLY, yearly: EA_YEARLY });
    expect(getPlanForPolarProductId(EA_MONTHLY)).toEqual({ plan: 'EARLY_ADOPTER', interval: 'monthly' });
    expect(getPlanForPolarProductId(EA_YEARLY)).toEqual({ plan: 'EARLY_ADOPTER', interval: 'yearly' });
  });

  it('never lets anyone buy an Early Adopter product', () => {
    expect(isPurchasableProductId(EA_MONTHLY)).toBe(false);
    expect(isPurchasableProductId(EA_YEARLY)).toBe(false);
  });

  it('returns null for unknown or missing products', () => {
    expect(getPlanForPolarProductId('not-a-product')).toBeNull();
    expect(getPlanForPolarProductId('')).toBeNull();
    expect(getPlanForPolarProductId(null)).toBeNull();
    expect(getPlanForPolarProductId(undefined)).toBeNull();
    expect(isPurchasableProductId(undefined)).toBe(false);
  });

  it('only offers products that have a Polar ID', () => {
    const configuredIds = Object.values(POLAR_PRODUCT_IDS).flatMap((ids) => [ids.monthly, ids.yearly]);

    expect([...SUBSCRIPTION_PRODUCT_IDS].sort()).toEqual(configuredIds.filter(Boolean).sort());
    expect(SUBSCRIPTION_PRODUCT_IDS.has('')).toBe(false);
  });

  it('returns no checkout product for a plan without a Polar ID', () => {
    for (const [plan, ids] of Object.entries(POLAR_PRODUCT_IDS)) {
      expect(getPolarProductId(plan, 'monthly')).toBe(ids.monthly || null);
      expect(getPolarProductId(plan, 'yearly')).toBe(ids.yearly || null);
    }

    expect(getPolarProductId('EARLY_ADOPTER', 'monthly')).toBeNull();
    expect(getPolarProductId('BASIC', 'monthly')).toBeNull();
  });

  it('maps filled-in product IDs to their plan and interval', () => {
    const productPlans = buildPolarProductPlanMap({
      STARTER: { monthly: 'starter-m', yearly: 'starter-y' },
      GROWTH: { monthly: 'growth-m', yearly: '' },
      SCALE: { monthly: '', yearly: '' }
    });

    expect(productPlans.get('starter-m')).toEqual({ plan: 'STARTER', interval: 'monthly' });
    expect(productPlans.get('starter-y')).toEqual({ plan: 'STARTER', interval: 'yearly' });
    expect(productPlans.get('growth-m')).toEqual({ plan: 'GROWTH', interval: 'monthly' });
    expect(productPlans.has('')).toBe(false);
    expect(productPlans.size).toBe(3);
  });
});

describe('extra storage add-on', () => {
  it('grants 1 TB of storage per unit for $50 a month', () => {
    expect(EXTRA_STORAGE_ADDON).toMatchObject({
      FEATURE: 'storageBytes',
      AMOUNT: 1099511627776,
      MONTHLY_PRICE_USD: 50
    });
  });

  it('is its own product, never a plan', () => {
    expect(EXTRA_STORAGE_ADDON_PRODUCT_ID).not.toBe(EXTRA_ORGANIZATION_ADDON_PRODUCT_ID);
    expect(getPlanForPolarProductId(EXTRA_STORAGE_ADDON_PRODUCT_ID)).toBeNull();
    expect(isPurchasableProductId(EXTRA_STORAGE_ADDON_PRODUCT_ID)).toBe(false);
  });
});

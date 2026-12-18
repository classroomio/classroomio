import { describe, expect, it } from 'vitest';

import {
  EXTRA_STORAGE_ADDON,
  PLAN,
  canBuyExtraStorage,
  computeEffectiveLimit,
  getLimitReachedAction,
  getPlanLimit,
  readAddonProductGrant
} from '../src/plans';

describe('computeEffectiveLimit', () => {
  it('returns the plan limit when nothing else is granted', () => {
    const result = computeEffectiveLimit('academies', PLAN.GROWTH, [], []);

    expect(result).toEqual({ planLimit: 3, addonAmount: 0, overrideAmount: 0, limit: 3 });
  });

  it('adds active add-on and override amounts for the same limit only', () => {
    const result = computeEffectiveLimit(
      'academies',
      PLAN.GROWTH,
      [
        { limitKey: 'academies', amount: 2 },
        { limitKey: 'students', amount: 500 }
      ],
      [{ limitKey: 'academies', amount: 1 }]
    );

    expect(result.limit).toBe(6);
    expect(result.addonAmount).toBe(2);
    expect(result.overrideAmount).toBe(1);
  });

  it('keeps an unlimited plan unlimited and ignores non-positive grants', () => {
    expect(computeEffectiveLimit('students', PLAN.ENTERPRISE, [{ limitKey: 'students', amount: 5 }], []).limit).toBe(
      Number.POSITIVE_INFINITY
    );
    expect(computeEffectiveLimit('students', PLAN.BASIC, [{ limitKey: 'students', amount: -10 }], []).limit).toBe(20);
  });

  it('adds every active storage add-on to the plan storage', () => {
    const storageAddon = { limitKey: 'storageBytes', amount: EXTRA_STORAGE_ADDON.AMOUNT * 2 };
    const result = computeEffectiveLimit('storageBytes', PLAN.GROWTH, [storageAddon], []);

    expect(result.addonAmount).toBe(2 * 1024 ** 4);
    expect(result.limit).toBe(getPlanLimit('storageBytes', PLAN.GROWTH) + 2 * 1024 ** 4);
  });

  it('gives Free five courses and everyone else unlimited', () => {
    expect(getPlanLimit('courses', PLAN.BASIC)).toBe(5);
    expect(getPlanLimit('courses', PLAN.STARTER)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('getLimitReachedAction', () => {
  it('offers the extra organization add-on to plans that already allow several academies', () => {
    expect(getLimitReachedAction('academies', PLAN.GROWTH)).toBe('buy_extra_organization');
    expect(getLimitReachedAction('academies', PLAN.SCALE)).toBe('buy_extra_organization');
  });

  it('offers an upgrade where a higher plan exists, including for Early Adopter', () => {
    expect(getLimitReachedAction('academies', PLAN.STARTER)).toBe('upgrade');
    expect(getLimitReachedAction('students', PLAN.BASIC)).toBe('upgrade');
    expect(getLimitReachedAction('students', PLAN.EARLY_ADOPTER)).toBe('upgrade');
  });

  it('sends Scale to sales for everything except academies', () => {
    expect(getLimitReachedAction('students', PLAN.SCALE)).toBe('contact_sales');
    expect(getLimitReachedAction('storageBytes', PLAN.SCALE)).toBe('contact_sales');
  });
});

describe('readAddonProductGrant', () => {
  it('reads the feature and amount from product metadata', () => {
    expect(readAddonProductGrant({ feature: 'academies', amount: '1' })).toEqual({
      limitKey: 'academies',
      amountPerUnit: 1
    });
  });

  it('reads a 1 TB storage grant without losing precision', () => {
    expect(readAddonProductGrant({ feature: 'storageBytes', amount: '1099511627776' })).toEqual({
      limitKey: 'storageBytes',
      amountPerUnit: EXTRA_STORAGE_ADDON.AMOUNT
    });
  });

  it('refuses a product without a usable feature and amount', () => {
    expect(readAddonProductGrant({ feature: 'academies' })).toBeNull();
    expect(readAddonProductGrant({ amount: '1' })).toBeNull();
    expect(readAddonProductGrant({ feature: 'academies', amount: '-3' })).toBeNull();
    expect(readAddonProductGrant(null)).toBeNull();
  });
});

describe('canBuyExtraStorage', () => {
  it('sells extra storage on Starter, Growth and Scale only', () => {
    for (const planName of [PLAN.STARTER, PLAN.GROWTH, PLAN.SCALE]) {
      expect(canBuyExtraStorage(planName)).toBe(true);
    }
    for (const planName of [PLAN.BASIC, PLAN.EARLY_ADOPTER, PLAN.ENTERPRISE, null, undefined]) {
      expect(canBuyExtraStorage(planName)).toBe(false);
    }
  });
});

import { describe, expect, it } from 'vitest';

import { PLAN } from '@cio/utils/plans';

import {
  getBillingUsageMeters,
  getPlanBannerAction,
  getPlanBannerTheme,
  getPlanPriceLine
} from './billing-usage-utils';

const GIGABYTE = 1024 ** 3;

describe('getBillingUsageMeters', () => {
  it('lists students, team members, academies and storage in that order', () => {
    const meters = getBillingUsageMeters({
      storageBytes: { used: 5 * GIGABYTE, limit: 25 * GIGABYTE },
      academies: { used: 1, limit: 3 },
      teamMembers: { used: 2, limit: 5 },
      students: { used: 150, limit: 1000 },
      templates: { used: 0, limit: null }
    });

    expect(meters.map((meter) => meter.resource)).toEqual(['students', 'teamMembers', 'academies', 'storageBytes']);
    expect(meters[0]).toEqual({
      resource: 'students',
      used: 150,
      limit: 1000,
      usedLabel: '150',
      limitLabel: '1,000',
      percent: 15
    });
    expect(meters[2].percent).toBe(33);
  });

  it('shows storage in readable units', () => {
    const [storage] = getBillingUsageMeters({ storageBytes: { used: 1.5 * GIGABYTE, limit: 1024 * GIGABYTE } });

    expect(storage.usedLabel).toBe('1.5 GB');
    expect(storage.limitLabel).toBe('1 TB');
    expect(storage.percent).toBe(0);
  });

  it('hides storage on a plan that has none', () => {
    expect(getBillingUsageMeters({ storageBytes: { used: 0, limit: 0 } })).toEqual([]);
  });

  it('shows an unlimited resource with an empty bar', () => {
    expect(getBillingUsageMeters({ students: { used: 9000, limit: null } })).toEqual([
      { resource: 'students', used: 9000, limit: null, usedLabel: '9,000', limitLabel: null, percent: 0 }
    ]);
  });

  it('caps the bar at full when an org is over its limit or has none', () => {
    expect(getBillingUsageMeters({ students: { used: 250, limit: 200 } })[0].percent).toBe(100);
    expect(getBillingUsageMeters({ teamMembers: { used: 1, limit: 0 } })[0].percent).toBe(100);
  });

  it('returns no meters when the account payload has no limits', () => {
    expect(getBillingUsageMeters(undefined)).toEqual([]);
    expect(getBillingUsageMeters({})).toEqual([]);
  });
});

describe('getPlanBannerTheme', () => {
  it('deepens the colour as the plan grows', () => {
    expect(getPlanBannerTheme(PLAN.BASIC).name).toBe('gray');
    expect(getPlanBannerTheme(PLAN.STARTER).name).toBe('sky');
    expect(getPlanBannerTheme(PLAN.GROWTH).name).toBe('blue');
    expect(getPlanBannerTheme(PLAN.SCALE).name).toBe('navy');
  });

  it('gives Early Adopter and Enterprise their own themes', () => {
    expect(getPlanBannerTheme(PLAN.EARLY_ADOPTER)).toMatchObject({ name: 'sand', background: '#F1EEE7' });
    expect(getPlanBannerTheme(PLAN.ENTERPRISE)).toMatchObject({ name: 'ink', background: '#17140F' });
  });

  it('uses a light button on dark themes', () => {
    expect(getPlanBannerTheme(PLAN.STARTER).button).toBe('default');
    expect(getPlanBannerTheme(PLAN.GROWTH).button).toBe('secondary');
    expect(getPlanBannerTheme(PLAN.ENTERPRISE).button).toBe('secondary');
  });

  it('falls back to the Free theme for a missing or unknown plan', () => {
    expect(getPlanBannerTheme(null).name).toBe('gray');
    expect(getPlanBannerTheme('UNKNOWN').name).toBe('gray');
  });
});

describe('getPlanPriceLine', () => {
  it('prices Free per organization', () => {
    expect(getPlanPriceLine(PLAN.BASIC, null)).toEqual({ key: 'settings.billing.banner.price.free' });
    expect(getPlanPriceLine(null, null)).toEqual({ key: 'settings.billing.banner.price.free' });
  });

  it('follows the subscription interval', () => {
    expect(getPlanPriceLine(PLAN.GROWTH, 'monthly')).toEqual({
      key: 'settings.billing.banner.price.monthly',
      price: '$158'
    });
    expect(getPlanPriceLine(PLAN.GROWTH, 'yearly')).toEqual({
      key: 'settings.billing.banner.price.yearly',
      price: '$948'
    });
  });

  it('leaves out the billing period when the interval is unknown', () => {
    expect(getPlanPriceLine(PLAN.STARTER, null)).toEqual({
      key: 'settings.billing.banner.price.per_month',
      price: '$78'
    });
  });

  it('describes Early Adopter and Enterprise without a list price', () => {
    expect(getPlanPriceLine(PLAN.EARLY_ADOPTER, 'yearly')).toEqual({
      key: 'settings.billing.banner.price.legacy_yearly'
    });
    expect(getPlanPriceLine(PLAN.EARLY_ADOPTER, null)).toEqual({ key: 'settings.billing.banner.price.legacy' });
    expect(getPlanPriceLine(PLAN.ENTERPRISE, 'yearly')).toEqual({ key: 'settings.billing.banner.price.custom' });
  });
});

describe('getPlanBannerAction', () => {
  const polar = { provider: 'polar', subscriptionId: 'sub_1', canPurchase: true };
  const manual = { provider: null, subscriptionId: null, canPurchase: true };

  it('offers an upgrade on Free and Early Adopter', () => {
    expect(getPlanBannerAction({ ...manual, planName: PLAN.BASIC })).toBe('upgrade');
    expect(getPlanBannerAction({ ...manual, planName: null })).toBe('upgrade');
    expect(getPlanBannerAction({ ...polar, planName: PLAN.EARLY_ADOPTER })).toBe('upgrade');
  });

  it('pairs a plan change with the billing portal on paid plans', () => {
    expect(getPlanBannerAction({ ...polar, planName: PLAN.GROWTH })).toBe('manage');
    expect(getPlanBannerAction({ ...polar, provider: 'lmz', planName: PLAN.SCALE })).toBe('manage');
    expect(getPlanBannerAction({ ...manual, planName: PLAN.STARTER })).toBe('change');
  });

  it('sends Enterprise to the portal only with a Polar subscription', () => {
    expect(getPlanBannerAction({ ...polar, planName: PLAN.ENTERPRISE })).toBe('portal');
    expect(getPlanBannerAction({ ...manual, planName: PLAN.ENTERPRISE })).toBe('contact');
    expect(getPlanBannerAction({ ...polar, provider: 'lmz', planName: PLAN.ENTERPRISE })).toBe('contact');
  });

  it('offers nothing to someone who cannot buy', () => {
    expect(getPlanBannerAction({ ...polar, canPurchase: false, planName: PLAN.GROWTH })).toBe('none');
  });
});

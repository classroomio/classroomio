import { describe, expect, it } from 'vitest';

import {
  CLOUD_PLANS,
  CLOUD_PRICING_PLANS,
  FREE_MIGRATION_PROMISE,
  FREE_PRICING_PLAN,
  PLAN,
  PRICING_COMPARE_TABLE,
  formatStorageBytes,
  getPlanEntitlements,
  getYearlyPricePerMonth
} from '../src/plans';

const SELF_SERVE_PLANS = [PLAN.STARTER, PLAN.GROWTH, PLAN.SCALE];

function findPlan(planName: string) {
  const plan = CLOUD_PRICING_PLANS.find((candidate) => candidate.plan === planName);
  if (!plan) throw new Error(`missing ${planName}`);

  return plan;
}

function findCompareRow(feature: string) {
  const row = PRICING_COMPARE_TABLE.flatMap((section) => section.rows).find(
    (candidate) => candidate.feature === feature
  );
  if (!row) throw new Error(`missing ${feature}`);

  return row;
}

describe('CLOUD_PRICING_PLANS', () => {
  it('lists Starter, Growth, Scale and Enterprise in order', () => {
    expect(CLOUD_PRICING_PLANS.map((plan) => plan.plan)).toEqual([
      PLAN.STARTER,
      PLAN.GROWTH,
      PLAN.SCALE,
      PLAN.ENTERPRISE
    ]);
  });

  it('prices yearly billing at half the monthly price', () => {
    for (const planName of SELF_SERVE_PLANS) {
      const plan = findPlan(planName);

      expect(getYearlyPricePerMonth(plan)).toBe((plan.monthlyPrice ?? 0) / 2);
    }
  });

  it('prices Enterprise by quote', () => {
    const enterprise = findPlan(PLAN.ENTERPRISE);

    expect(enterprise.monthlyPrice).toBeNull();
    expect(getYearlyPricePerMonth(enterprise)).toBeNull();
  });

  it('advertises the learner and team member limits the app enforces', () => {
    for (const planName of SELF_SERVE_PLANS) {
      const plan = findPlan(planName);
      const entitlements = getPlanEntitlements(planName);

      expect(plan.learnersLabel).toBe(`${entitlements.students.toLocaleString('en-US')} learners`);
      expect(plan.features.map((feature) => feature.text)).toContain(
        `${entitlements.teamMembers.toLocaleString('en-US')} team members`
      );
    }
  });
});

describe('PRICING_COMPARE_TABLE', () => {
  it('takes usage limits from the plan entitlements', () => {
    const entitlements = [PLAN.BASIC, ...SELF_SERVE_PLANS].map(getPlanEntitlements);

    expect(findCompareRow('Number of organizations').values.slice(0, 4)).toEqual(
      entitlements.map((plan) => String(plan.academies))
    );
    expect(findCompareRow('Video storage').values.slice(0, 4)).toEqual(
      entitlements.map((plan) => (plan.storageBytes > 0 ? formatStorageBytes(plan.storageBytes) : 'Embeds only'))
    );
    expect(findCompareRow('Video storage').values.slice(1, 4)).toEqual(['100 GB', '500 GB', '2 TB']);
    expect(findCompareRow('Courses').values).toEqual(['5', 'Unlimited', 'Unlimited', 'Unlimited', 'Unlimited']);
    expect(findCompareRow('Video bandwidth').values).toEqual(Array(5).fill('Unlimited'));
    expect(findCompareRow('SCORM 1.2 and 2004 import').values).toEqual([false, false, true, true, true]);
    expect(findCompareRow('API').values).toEqual([
      false,
      false,
      '100 requests per minute',
      '1,000 requests per minute',
      '1,000 requests per minute'
    ]);
    for (const feature of ['SCIM', 'Audit logs']) {
      expect(findCompareRow(feature).values[4]).toBe('Coming soon');
    }
    expect(findCompareRow('AI tokens a month').values).toEqual(['0.5M', '3M', '5M', '10M', 'Custom']);
  });
});

describe('CLOUD_PLANS dashboard cards', () => {
  it('shows the website prices', () => {
    expect(CLOUD_PLANS.STARTER.PRICE).toMatchObject({ CURRENCY: '$', MONTHLY: '78', YEARLY: '468' });
    expect(CLOUD_PLANS.SCALE.PRICE).toMatchObject({ MONTHLY: '380', YEARLY: '2,280' });
    expect(CLOUD_PLANS.ENTERPRISE.PRICE).toMatchObject({ CURRENCY: '', MONTHLY: 'Custom', YEARLY: 'Custom' });
  });

  it('lists the website features with the learner limit after the plan it builds on', () => {
    expect(CLOUD_PLANS.STARTER.FEATURES[0]).toBe('200 learners');
    expect(CLOUD_PLANS.GROWTH.FEATURES.slice(0, 2)).toEqual(['Everything in Starter, plus:', '1,000 learners']);
  });

  it('sends Enterprise to sales instead of checkout', () => {
    expect(CLOUD_PLANS.ENTERPRISE.CTA).toMatchObject({ DASHBOARD_LINK: 'https://cal.com/classroomio/enterprise' });
    expect(CLOUD_PLANS.ENTERPRISE.CTA).not.toHaveProperty('PRODUCT_ID');
  });
});

describe('Free plan on the pricing page', () => {
  it('advertises the limits the Free plan enforces', () => {
    const free = getPlanEntitlements(PLAN.BASIC);

    expect(FREE_PRICING_PLAN.learnersLabel).toBe(`${free.students} learners`);
    expect(findCompareRow('Maximum learners').values[0]).toBe(String(free.students));
    expect(findCompareRow('Video storage').values[0]).toBe('Embeds only');
    expect(FREE_PRICING_PLAN.features.map((feature) => feature.text)).toContain('Up to 5 courses');
  });

  it('keeps every compare row to one value per plan column', () => {
    const rows = PRICING_COMPARE_TABLE.flatMap((section) => section.rows);

    for (const row of rows) expect(row.values).toHaveLength(5);
  });

  it('promises free migration in 48 hours', () => {
    expect(FREE_MIGRATION_PROMISE.hours).toBe(48);
    expect(FREE_MIGRATION_PROMISE.href).toBe('https://cal.com/classroomio/migration');
  });
});

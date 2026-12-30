import { describe, expect, it } from 'vitest';

import {
  CLOUD_PLANS,
  CLOUD_PRICING_PLANS,
  EXTRA_ORGANIZATION_ADDON,
  EXTRA_STORAGE_ADDON,
  FREE_MIGRATION_PROMISE,
  FREE_PRICING_PLAN,
  PLAN,
  PLAN_FEATURE,
  PRICING_COMPARE_TABLE,
  formatStorageBytes,
  getPlanEntitlements,
  getYearlyPricePerMonth,
  hasPlanFeature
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

  it('prices extra organizations beneath the organization line on the plans that can buy them', () => {
    const extraOrganizationNote = `then $${EXTRA_ORGANIZATION_ADDON.MONTHLY_PRICE_USD}/month per extra organization`;

    for (const planName of [PLAN.GROWTH, PLAN.SCALE]) {
      const academies = getPlanEntitlements(planName).academies;

      expect(findPlan(planName).features).toContainEqual({
        text: `Up to ${academies} organizations`,
        note: extraOrganizationNote
      });
    }
    expect(findPlan(PLAN.STARTER).features.map((feature) => feature.note)).not.toContain(
      expect.stringContaining('per extra organization')
    );
    expect(findPlan(PLAN.ENTERPRISE).features.filter((feature) => feature.note)).toEqual([]);
  });

  it('prices extra storage beneath the storage line on every self-serve plan', () => {
    const extraStorageNote = `then $${EXTRA_STORAGE_ADDON.MONTHLY_PRICE_USD}/month per extra 1 TB`;

    for (const planName of SELF_SERVE_PLANS) {
      const storageLine = findPlan(planName).features.find((feature) => feature.text.includes('video storage'));

      expect(storageLine?.note).toBe(extraStorageNote);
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
    expect(findCompareRow('Video thumbnail regeneration').values).toEqual([false, false, true, true, true]);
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

  it('computes every feature column from the plan entitlements', () => {
    const rowFeatures: Record<string, (typeof PLAN_FEATURE)[keyof typeof PLAN_FEATURE]> = {
      'All quiz question types': PLAN_FEATURE.PREMIUM_QUESTION_TYPES,
      'Branded certificates': PLAN_FEATURE.CERTIFICATES,
      'Learning path certificates': PLAN_FEATURE.LEARNING_PATHS,
      'Certificate expiry dates': PLAN_FEATURE.VERIFIABLE_CERTIFICATES,
      'Advanced certification programmes': PLAN_FEATURE.ADVANCED_CERTIFICATION,
      'Custom branding': PLAN_FEATURE.CUSTOM_BRANDING,
      'Customisable student emails': PLAN_FEATURE.CUSTOM_STUDENT_EMAILS,
      'Custom domain with SSL': PLAN_FEATURE.CUSTOM_DOMAIN,
      'Remove ClassroomIO branding': PLAN_FEATURE.REMOVE_BRANDING,
      'Webhooks with a delivery log': PLAN_FEATURE.PUBLIC_API,
      'SSO (OIDC)': PLAN_FEATURE.SSO
    };
    const columns = [PLAN.BASIC, PLAN.STARTER, PLAN.GROWTH, PLAN.SCALE, PLAN.ENTERPRISE];

    for (const [feature, planFeature] of Object.entries(rowFeatures)) {
      expect(findCompareRow(feature).values).toEqual(columns.map((planName) => hasPlanFeature(planName, planFeature)));
    }
  });

  it('includes Video Maker from Growth, with trial videos below it', () => {
    expect(findCompareRow('Video Maker').values).toEqual(['2 trial videos', '2 trial videos', true, true, true]);
  });

  it('lists video transcription and the student AI assistant as separate rows', () => {
    expect(findCompareRow('Video transcription a month').values).toEqual([
      'Not included',
      '1 h',
      '5 h',
      '20 h',
      'Unlimited'
    ]);
    expect(findCompareRow('Extra transcription hours').values).toEqual([
      false,
      'From $1/hour',
      'From $1/hour',
      'From $1/hour',
      true
    ]);
    expect(findCompareRow('Student AI assistant').values).toEqual(Array(5).fill(true));
    expect(PRICING_COMPARE_TABLE.flatMap((section) => section.rows).map((row) => row.feature)).not.toContain(
      'Video transcription and AI assistant'
    );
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

  it('lists video transcription and the student AI assistant as separate Starter lines', () => {
    expect(CLOUD_PLANS.STARTER.FEATURES).toEqual(
      expect.arrayContaining(['1 h of video transcription a month', 'Student AI assistant'])
    );
    expect(CLOUD_PLANS.STARTER.FEATURES).not.toContain('Video transcription and AI assistant');
    expect(FREE_PRICING_PLAN.features.map((feature) => feature.text)).toContain('Student AI assistant');
    expect(FREE_PRICING_PLAN.features.some((feature) => feature.text.includes('transcription'))).toBe(false);
  });

  it('lists video thumbnail regeneration on the Growth card and not on Starter', () => {
    expect(CLOUD_PLANS.GROWTH.FEATURES).toContain('Video thumbnail regeneration');
    expect(CLOUD_PLANS.STARTER.FEATURES).not.toContain('Video thumbnail regeneration');
    expect(CLOUD_PLANS.SCALE.FEATURES).toContain('Everything in Growth, plus:');
  });

  it('carries the extra organization price as a note on the organization line', () => {
    expect(CLOUD_PLANS.GROWTH.FEATURE_NOTES).toMatchObject({
      'Up to 3 organizations': `then $${EXTRA_ORGANIZATION_ADDON.MONTHLY_PRICE_USD}/month per extra organization`
    });
    expect(CLOUD_PLANS.SCALE.FEATURES).toContain('Up to 5 organizations');
    expect(Object.values(CLOUD_PLANS.STARTER.FEATURE_NOTES)).not.toContain(
      `then $${EXTRA_ORGANIZATION_ADDON.MONTHLY_PRICE_USD}/month per extra organization`
    );
  });

  it('carries the extra storage price as a note on the storage line', () => {
    const extraStorageNote = `then $${EXTRA_STORAGE_ADDON.MONTHLY_PRICE_USD}/month per extra 1 TB`;

    expect(CLOUD_PLANS.STARTER.FEATURE_NOTES).toEqual({
      '100 GB video storage and unlimited video bandwidth': extraStorageNote,
      '1 h of video transcription a month': 'then from $1/hour for extra hours'
    });
    expect(CLOUD_PLANS.GROWTH.FEATURE_NOTES['500 GB video storage']).toBe(extraStorageNote);
    expect(CLOUD_PLANS.SCALE.FEATURE_NOTES['2 TB video storage']).toBe(extraStorageNote);
    expect(CLOUD_PLANS.ENTERPRISE.FEATURE_NOTES).toEqual({});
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

  it('offers certificate verification on Starter and certificate expiry from Growth', () => {
    expect(findCompareRow('Certificate verification codes').values).toEqual([false, true, true, true, true]);
    expect(findCompareRow('Certificate expiry dates').values).toEqual([false, false, true, true, true]);
    expect(findCompareRow('Learning path certificates').values).toEqual([false, false, true, true, true]);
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

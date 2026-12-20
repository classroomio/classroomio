import { describe, expect, it } from 'vitest';
import { PLAN, PLAN_FEATURE } from '@cio/utils/plans';

import { getDowngradePath, getPlanDowngradeImpact, isPlanDowngrade } from './plan-downgrade-utils';

const GIGABYTE = 1024 ** 3;

describe('isPlanDowngrade', () => {
  it('treats a lower paid plan and Free as downgrades', () => {
    expect(isPlanDowngrade(PLAN.SCALE, PLAN.GROWTH)).toBe(true);
    expect(isPlanDowngrade(PLAN.GROWTH, PLAN.STARTER)).toBe(true);
    expect(isPlanDowngrade(PLAN.STARTER, PLAN.BASIC)).toBe(true);
    expect(isPlanDowngrade(PLAN.EARLY_ADOPTER, PLAN.STARTER)).toBe(true);
  });

  it('does not treat upgrades, the same plan or unknown plans as downgrades', () => {
    expect(isPlanDowngrade(PLAN.STARTER, PLAN.GROWTH)).toBe(false);
    expect(isPlanDowngrade(PLAN.GROWTH, PLAN.GROWTH)).toBe(false);
    expect(isPlanDowngrade(null, PLAN.STARTER)).toBe(false);
    expect(isPlanDowngrade(PLAN.EARLY_ADOPTER, PLAN.GROWTH)).toBe(false);
    expect(isPlanDowngrade('LEGACY', PLAN.BASIC)).toBe(false);
  });
});

describe('getPlanDowngradeImpact', () => {
  it('lists each resource above the new plan limit with formatted labels', () => {
    const impact = getPlanDowngradeImpact(PLAN.GROWTH, PLAN.BASIC, {
      students: { used: 1200, limit: 1000 },
      teamMembers: { used: 4, limit: 5 },
      courses: { used: 12, limit: null },
      templates: { used: 2, limit: 25 },
      academies: { used: 2, limit: 3 },
      storageBytes: { used: 2 * GIGABYTE, limit: 500 * GIGABYTE }
    });

    expect(impact.overages.map((overage) => overage.resource)).toEqual([
      'students',
      'teamMembers',
      'courses',
      'templates',
      'academies',
      'storageBytes'
    ]);
    expect(impact.overages[0]).toMatchObject({ used: 1200, newLimit: 20, usedLabel: '1,200', newLimitLabel: '20' });
    expect(impact.locksOrganizations).toBe(true);
  });

  it('leaves out resources within the new limit, unlimited ones and ones missing from the usage', () => {
    const impact = getPlanDowngradeImpact(PLAN.SCALE, PLAN.GROWTH, {
      students: { used: 900, limit: 5000 },
      teamMembers: { used: 5, limit: 15 },
      courses: { used: 400, limit: null }
    });

    expect(impact.overages).toEqual([]);
    expect(impact.locksOrganizations).toBe(false);
  });

  it('names the features the current plan has and the new plan lacks', () => {
    const impact = getPlanDowngradeImpact(PLAN.GROWTH, PLAN.STARTER, {});

    expect(impact.lostFeatures).toEqual([
      PLAN_FEATURE.CUSTOM_DOMAIN,
      PLAN_FEATURE.REMOVE_BRANDING,
      PLAN_FEATURE.VERIFIABLE_CERTIFICATES,
      PLAN_FEATURE.SCORM,
      PLAN_FEATURE.LEARNING_PATHS,
      PLAN_FEATURE.PUBLIC_API,
      PLAN_FEATURE.ADVANCED_ANALYTICS,
      PLAN_FEATURE.CUSTOM_STUDENT_EMAILS
    ]);
  });

  it('handles empty usage', () => {
    expect(getPlanDowngradeImpact(PLAN.STARTER, PLAN.BASIC, null).overages).toEqual([]);
  });
});

describe('getDowngradePath', () => {
  const admin = { isAdmin: true, isSecondaryOrganization: false };

  it('sends a Polar subscription to the billing portal', () => {
    expect(getDowngradePath({ ...admin, currentPlanName: PLAN.SCALE, provider: 'polar', customerId: 'cus_1' })).toBe(
      'portal'
    );
  });

  it('sends a plan granted by hand to the billing portal when the org bought an add-on', () => {
    expect(getDowngradePath({ ...admin, currentPlanName: PLAN.GROWTH, provider: null, customerId: 'cus_2' })).toBe(
      'portal'
    );
    expect(
      getDowngradePath({ ...admin, currentPlanName: PLAN.ENTERPRISE, provider: 'manual', customerId: 'cus_3' })
    ).toBe('portal');
  });

  it('sends an org with no Polar customer to support', () => {
    expect(getDowngradePath({ ...admin, currentPlanName: PLAN.GROWTH, provider: null, customerId: null })).toBe(
      'contact_support'
    );
    expect(getDowngradePath({ ...admin, currentPlanName: PLAN.STARTER, provider: 'lmz', customerId: 'lmz_1' })).toBe(
      'contact_support'
    );
  });

  it('offers nothing on Free, to non-admins or in an additional organization', () => {
    const paid = { currentPlanName: PLAN.GROWTH, provider: 'polar', customerId: 'cus_1' };

    expect(getDowngradePath({ ...admin, ...paid, currentPlanName: PLAN.BASIC })).toBe('none');
    expect(getDowngradePath({ ...admin, ...paid, currentPlanName: null })).toBe('none');
    expect(getDowngradePath({ ...paid, isAdmin: false, isSecondaryOrganization: false })).toBe('none');
    expect(getDowngradePath({ ...paid, isAdmin: true, isSecondaryOrganization: true })).toBe('none');
  });
});

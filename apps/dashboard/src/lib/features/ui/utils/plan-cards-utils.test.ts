import { describe, expect, it } from 'vitest';
import { FREE_PRICING_PLAN } from '@cio/utils/plans';

import { getFreePlanCard } from './plan-cards-utils';
import { getUpgradePlanAction } from './upgrade-plan-utils';

describe('getFreePlanCard', () => {
  it('uses the website copy for the Free plan', () => {
    const card = getFreePlanCard();

    expect(card.NAME).toBe(FREE_PRICING_PLAN.name);
    expect(card.FEATURES[0]).toBe(FREE_PRICING_PLAN.learnersLabel);
    expect(card.FEATURES).toHaveLength(FREE_PRICING_PLAN.features.length + 1);
  });

  it('can never be bought', () => {
    const org = {
      currentPlanName: 'STARTER',
      hasPolarSubscription: true,
      isAdmin: true,
      isSecondaryOrganization: false
    };

    expect(getUpgradePlanAction('BASIC', getFreePlanCard(), 'monthly', org)).toEqual({ kind: 'unavailable' });
  });

  it('is the current plan for a free org', () => {
    const org = {
      currentPlanName: 'BASIC',
      hasPolarSubscription: false,
      isAdmin: true,
      isSecondaryOrganization: false
    };

    expect(getUpgradePlanAction('BASIC', getFreePlanCard(), 'monthly', org)).toEqual({ kind: 'current' });
  });
});

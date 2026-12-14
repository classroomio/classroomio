import { describe, expect, it } from 'vitest';

import {
  getUpgradePlanAction,
  needsEarlyAdopterSwitchConfirmation,
  type UpgradeOrgContext
} from './upgrade-plan-utils';

const growth = { CTA: { IS_DISABLED: false, PRODUCT_ID: 'growth-m', PRODUCT_ID_YEARLY: 'growth-y' } };
const unpricedGrowth = { CTA: { IS_DISABLED: false, PRODUCT_ID: '', PRODUCT_ID_YEARLY: '' } };
const enterprise = { CTA: { IS_DISABLED: false, DASHBOARD_LINK: 'https://cal.com/classroomio/enterprise' } };

const freeOrg: UpgradeOrgContext = {
  currentPlanName: null,
  hasPolarSubscription: false,
  isAdmin: true,
  isSecondaryOrganization: false
};
const earlyAdopterOrg: UpgradeOrgContext = { ...freeOrg, currentPlanName: 'EARLY_ADOPTER', hasPolarSubscription: true };

describe('getUpgradePlanAction', () => {
  it('opens a checkout for the chosen interval when the org has no subscription', () => {
    expect(getUpgradePlanAction('GROWTH', growth, 'monthly', freeOrg)).toEqual({
      kind: 'checkout',
      productId: 'growth-m'
    });
    expect(getUpgradePlanAction('GROWTH', growth, 'yearly', freeOrg)).toEqual({
      kind: 'checkout',
      productId: 'growth-y'
    });
  });

  it('changes the existing subscription instead of buying a second one', () => {
    expect(getUpgradePlanAction('GROWTH', growth, 'monthly', earlyAdopterOrg)).toEqual({
      kind: 'change',
      productId: 'growth-m'
    });
  });

  it('leaves subscription changes to admins', () => {
    expect(getUpgradePlanAction('GROWTH', growth, 'monthly', { ...earlyAdopterOrg, isAdmin: false })).toEqual({
      kind: 'admin_only'
    });
  });

  it('turns the button off while a plan has no Polar product', () => {
    expect(getUpgradePlanAction('GROWTH', unpricedGrowth, 'monthly', freeOrg)).toEqual({ kind: 'unavailable' });
    expect(getUpgradePlanAction('GROWTH', unpricedGrowth, 'yearly', earlyAdopterOrg)).toEqual({
      kind: 'unavailable'
    });
  });

  it('turns the button off in a secondary organization, whose billing lives on the primary', () => {
    expect(getUpgradePlanAction('GROWTH', growth, 'monthly', { ...freeOrg, isSecondaryOrganization: true })).toEqual({
      kind: 'unavailable'
    });
  });

  it('marks the plan the org is already on', () => {
    expect(getUpgradePlanAction('GROWTH', growth, 'monthly', { ...freeOrg, currentPlanName: 'GROWTH' })).toEqual({
      kind: 'current'
    });
  });

  it('sends Enterprise to sales', () => {
    expect(getUpgradePlanAction('ENTERPRISE', enterprise, 'monthly', freeOrg)).toEqual({
      kind: 'contact',
      link: 'https://cal.com/classroomio/enterprise'
    });
  });
});

describe('needsEarlyAdopterSwitchConfirmation', () => {
  it('asks Early Adopter orgs to confirm before switching or buying', () => {
    expect(needsEarlyAdopterSwitchConfirmation({ kind: 'change', productId: 'growth-m' }, 'EARLY_ADOPTER')).toBe(true);
    expect(needsEarlyAdopterSwitchConfirmation({ kind: 'checkout', productId: 'growth-m' }, 'EARLY_ADOPTER')).toBe(
      true
    );
  });

  it('does not ask anyone else, or for contact and disabled cards', () => {
    expect(needsEarlyAdopterSwitchConfirmation({ kind: 'change', productId: 'growth-m' }, 'STARTER')).toBe(false);
    expect(needsEarlyAdopterSwitchConfirmation({ kind: 'checkout', productId: 'growth-m' }, null)).toBe(false);
    expect(needsEarlyAdopterSwitchConfirmation({ kind: 'contact', link: 'x' }, 'EARLY_ADOPTER')).toBe(false);
    expect(needsEarlyAdopterSwitchConfirmation({ kind: 'unavailable' }, 'EARLY_ADOPTER')).toBe(false);
  });
});

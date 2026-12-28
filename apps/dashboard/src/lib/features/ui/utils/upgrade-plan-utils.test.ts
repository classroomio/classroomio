import { describe, expect, it } from 'vitest';

import {
  UPGRADE_CONFIRMATION_MAX_POLLS,
  UPGRADE_CONFIRMATION_POLL_MS,
  UPGRADE_CONFIRMATION_SLOW_POLL_MS,
  getDefaultBillingInterval,
  getUpgradeConfirmationPollDelay,
  getUpgradePlanAction,
  isUpgradeConfirmed,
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

  describe('lower plans', () => {
    const starter = { CTA: { IS_DISABLED: false, PRODUCT_ID: 'starter-m', PRODUCT_ID_YEARLY: 'starter-y' } };
    const scale = { CTA: { IS_DISABLED: false, PRODUCT_ID: 'scale-m', PRODUCT_ID_YEARLY: 'scale-y' } };
    const manualGrowthOrg: UpgradeOrgContext = { ...freeOrg, currentPlanName: 'GROWTH' };
    const manualEnterpriseOrg: UpgradeOrgContext = { ...freeOrg, currentPlanName: 'ENTERPRISE' };

    it('offers a lower plan on a plan granted by hand as a downgrade, not a checkout', () => {
      expect(getUpgradePlanAction('STARTER', starter, 'monthly', manualGrowthOrg)).toEqual({
        kind: 'downgrade'
      });
    });

    it('keeps the checkout for a higher plan', () => {
      expect(getUpgradePlanAction('SCALE', scale, 'yearly', manualGrowthOrg)).toEqual({
        kind: 'checkout',
        productId: 'scale-y'
      });
    });

    it('offers every lower plan on Enterprise as a downgrade', () => {
      expect(getUpgradePlanAction('STARTER', starter, 'monthly', manualEnterpriseOrg)).toEqual({
        kind: 'downgrade'
      });
      expect(getUpgradePlanAction('GROWTH', growth, 'monthly', manualEnterpriseOrg)).toEqual({
        kind: 'downgrade'
      });
      expect(getUpgradePlanAction('SCALE', scale, 'monthly', manualEnterpriseOrg)).toEqual({
        kind: 'downgrade'
      });
    });

    it('leaves the downgrade to admins of the primary organization', () => {
      expect(getUpgradePlanAction('STARTER', starter, 'monthly', { ...manualGrowthOrg, isAdmin: false })).toEqual({
        kind: 'admin_only'
      });
      expect(
        getUpgradePlanAction('STARTER', starter, 'monthly', { ...manualGrowthOrg, isSecondaryOrganization: true })
      ).toEqual({ kind: 'unavailable' });
    });

    it('offers a lower plan on a Polar subscription as a downgrade, not an in-app plan change', () => {
      const polarGrowthOrg: UpgradeOrgContext = { ...manualGrowthOrg, hasPolarSubscription: true };

      expect(getUpgradePlanAction('STARTER', starter, 'monthly', polarGrowthOrg)).toEqual({ kind: 'downgrade' });
      expect(getUpgradePlanAction('SCALE', scale, 'monthly', polarGrowthOrg)).toEqual({
        kind: 'change',
        productId: 'scale-m'
      });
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

describe('getUpgradeConfirmationPollDelay', () => {
  it('polls quickly until the bound is reached', () => {
    expect(getUpgradeConfirmationPollDelay(0)).toBe(UPGRADE_CONFIRMATION_POLL_MS);
    expect(getUpgradeConfirmationPollDelay(UPGRADE_CONFIRMATION_MAX_POLLS - 1)).toBe(UPGRADE_CONFIRMATION_POLL_MS);
  });

  it('keeps polling at the slower pace once the bound is reached', () => {
    expect(getUpgradeConfirmationPollDelay(UPGRADE_CONFIRMATION_MAX_POLLS)).toBe(UPGRADE_CONFIRMATION_SLOW_POLL_MS);
    expect(getUpgradeConfirmationPollDelay(UPGRADE_CONFIRMATION_MAX_POLLS * 10)).toBe(
      UPGRADE_CONFIRMATION_SLOW_POLL_MS
    );
  });
});

describe('isUpgradeConfirmed', () => {
  const pending = {
    hasOrg: true,
    isConfirming: true,
    isModalOpen: true,
    alreadyCelebrated: false,
    currentPlanName: 'GROWTH',
    requestedPlan: null
  };

  it('confirms a pending checkout once the org is on a purchasable plan', () => {
    expect(isUpgradeConfirmed(pending)).toBe(true);
    expect(isUpgradeConfirmed({ ...pending, requestedPlan: 'GROWTH' })).toBe(true);
  });

  it('never confirms again after the celebration has fired', () => {
    expect(isUpgradeConfirmed({ ...pending, alreadyCelebrated: true })).toBe(false);
  });

  it('waits for the org, the modal, a pending checkout, the requested plan and a purchasable plan', () => {
    expect(isUpgradeConfirmed({ ...pending, hasOrg: false })).toBe(false);
    expect(isUpgradeConfirmed({ ...pending, isConfirming: false })).toBe(false);
    expect(isUpgradeConfirmed({ ...pending, isModalOpen: false })).toBe(false);
    expect(isUpgradeConfirmed({ ...pending, requestedPlan: 'SCALE' })).toBe(false);
    expect(isUpgradeConfirmed({ ...pending, currentPlanName: 'BASIC' })).toBe(false);
    expect(isUpgradeConfirmed({ ...pending, currentPlanName: null })).toBe(false);
  });
});

describe('getDefaultBillingInterval', () => {
  it('opens on yearly for an org that goes through checkout', () => {
    expect(getDefaultBillingInterval(false)).toBe('yearly');
  });

  it('opens on monthly for an org whose subscription changes without a checkout', () => {
    expect(getDefaultBillingInterval(true)).toBe('monthly');
  });
});

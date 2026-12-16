import { describe, expect, it } from 'vitest';

import {
  buildAddonCheckoutUrl,
  buildPolarPortalUrl,
  resolveAddonCheckoutAccess,
  resolveBillingPortalAccess,
  resolveExtraStorageCheckoutAccess,
  resolvePlanChangeAccess
} from './billing-portal-utils';

const ORG_ID = 'org-1';

function membership(overrides: Partial<Parameters<typeof resolveBillingPortalAccess>[0][number]> = {}) {
  return {
    id: ORG_ID,
    roleId: 1,
    plans: [{ planName: 'EARLY_ADOPTER', isActive: true, customerId: 'cus_123' }],
    ...overrides
  };
}

describe('resolveBillingPortalAccess', () => {
  it('allows an org admin with an active billing customer', () => {
    expect(resolveBillingPortalAccess([membership()], ORG_ID)).toEqual({
      status: 'allowed',
      customerId: 'cus_123'
    });
  });

  it('allows an admin when the stored plan uses the webhook customer id format', () => {
    const webhookFormat = membership({
      plans: [{ planName: 'EARLY_ADOPTER', isActive: true, customer_id: 'cus_456' }]
    });

    expect(resolveBillingPortalAccess([webhookFormat], ORG_ID)).toEqual({
      status: 'allowed',
      customerId: 'cus_456'
    });
  });

  it('forbids tutors and students of the org', () => {
    expect(resolveBillingPortalAccess([membership({ roleId: 2 })], ORG_ID)).toEqual({ status: 'forbidden' });
    expect(resolveBillingPortalAccess([membership({ roleId: 3 })], ORG_ID)).toEqual({ status: 'forbidden' });
  });

  it('forbids orgs the user does not belong to, and a missing org id', () => {
    expect(resolveBillingPortalAccess([membership()], 'org-2')).toEqual({ status: 'forbidden' });
    expect(resolveBillingPortalAccess([membership()], null)).toEqual({ status: 'forbidden' });
    expect(resolveBillingPortalAccess([], ORG_ID)).toEqual({ status: 'forbidden' });
  });

  it('reports no customer when the active plan has none', () => {
    const withoutCustomer = membership({ plans: [{ planName: 'EARLY_ADOPTER', isActive: true, customerId: null }] });

    expect(resolveBillingPortalAccess([withoutCustomer], ORG_ID)).toEqual({ status: 'no-customer' });
  });

  it('ignores customers on inactive plans', () => {
    const inactiveOnly = membership({ plans: [{ planName: 'EARLY_ADOPTER', isActive: false, customerId: 'cus_old' }] });

    expect(resolveBillingPortalAccess([inactiveOnly], ORG_ID)).toEqual({ status: 'no-customer' });
    expect(resolveBillingPortalAccess([membership({ plans: null })], ORG_ID)).toEqual({ status: 'no-customer' });
  });
});

describe('resolvePlanChangeAccess', () => {
  const polarPlan = { planName: 'EARLY_ADOPTER', isActive: true, provider: 'polar', subscriptionId: 'sub_1' };

  it('allows an org admin whose active plan is a Polar subscription', () => {
    expect(resolvePlanChangeAccess([membership({ plans: [polarPlan] })], ORG_ID)).toEqual({
      status: 'allowed',
      subscriptionId: 'sub_1',
      planName: 'EARLY_ADOPTER'
    });
  });

  it('forbids tutors, students and orgs the user does not belong to', () => {
    expect(resolvePlanChangeAccess([membership({ roleId: 2, plans: [polarPlan] })], ORG_ID)).toEqual({
      status: 'forbidden'
    });
    expect(resolvePlanChangeAccess([membership({ roleId: 3, plans: [polarPlan] })], ORG_ID)).toEqual({
      status: 'forbidden'
    });
    expect(resolvePlanChangeAccess([membership({ plans: [polarPlan] })], 'other-org')).toEqual({
      status: 'forbidden'
    });
    expect(resolvePlanChangeAccess([membership({ plans: [polarPlan] })], null)).toEqual({ status: 'forbidden' });
  });

  it('reports no subscription for free orgs, inactive plans and plans billed outside Polar', () => {
    expect(resolvePlanChangeAccess([membership({ plans: [] })], ORG_ID)).toEqual({ status: 'no-subscription' });
    expect(resolvePlanChangeAccess([membership({ plans: [{ ...polarPlan, isActive: false }] })], ORG_ID)).toEqual({
      status: 'no-subscription'
    });
    expect(resolvePlanChangeAccess([membership({ plans: [{ ...polarPlan, provider: 'lmz' }] })], ORG_ID)).toEqual({
      status: 'no-subscription'
    });
    expect(resolvePlanChangeAccess([membership({ plans: [{ ...polarPlan, subscriptionId: null }] })], ORG_ID)).toEqual({
      status: 'no-subscription'
    });
  });
});

describe('resolveAddonCheckoutAccess', () => {
  function paidMembership(planName: string, overrides: Record<string, unknown> = {}) {
    return membership({
      siteName: 'acme',
      memberId: 42,
      plans: [{ planName, isActive: true, customerId: 'cus_123' }],
      ...overrides
    });
  }

  it('allows an admin on a plan that already allows several academies', () => {
    expect(resolveAddonCheckoutAccess([paidMembership('GROWTH')], ORG_ID)).toEqual({
      status: 'allowed',
      orgId: ORG_ID,
      orgSlug: 'acme',
      memberId: 42
    });
  });

  it('refuses a plan limited to one academy', () => {
    expect(resolveAddonCheckoutAccess([paidMembership('STARTER')], ORG_ID)).toEqual({ status: 'not-eligible' });
    expect(resolveAddonCheckoutAccess([paidMembership('BASIC')], ORG_ID)).toEqual({ status: 'not-eligible' });
  });

  it('forbids tutors, students, other orgs and a missing org id', () => {
    expect(resolveAddonCheckoutAccess([paidMembership('GROWTH', { roleId: 2 })], ORG_ID)).toEqual({
      status: 'forbidden'
    });
    expect(resolveAddonCheckoutAccess([paidMembership('GROWTH', { roleId: 3 })], ORG_ID)).toEqual({
      status: 'forbidden'
    });
    expect(resolveAddonCheckoutAccess([paidMembership('GROWTH')], 'other')).toEqual({ status: 'forbidden' });
    expect(resolveAddonCheckoutAccess([paidMembership('GROWTH')], null)).toEqual({ status: 'forbidden' });
  });
});

describe('resolveExtraStorageCheckoutAccess', () => {
  function primaryMembership(planName: string, overrides: Record<string, unknown> = {}) {
    return membership({
      siteName: 'acme',
      memberId: 42,
      parentOrganizationId: null,
      plans: [{ planName, isActive: true, customerId: 'cus_123' }],
      ...overrides
    });
  }

  it('allows an admin of a primary organization on Starter, Growth or Scale', () => {
    for (const planName of ['STARTER', 'GROWTH', 'SCALE']) {
      expect(resolveExtraStorageCheckoutAccess([primaryMembership(planName)], ORG_ID)).toEqual({
        status: 'allowed',
        orgId: ORG_ID,
        orgSlug: 'acme',
        memberId: 42
      });
    }
  });

  it('refuses Free, Early Adopter, Enterprise and an organization under a primary', () => {
    for (const planName of ['BASIC', 'EARLY_ADOPTER', 'ENTERPRISE']) {
      expect(resolveExtraStorageCheckoutAccess([primaryMembership(planName)], ORG_ID)).toEqual({
        status: 'not-eligible'
      });
    }
    expect(
      resolveExtraStorageCheckoutAccess([primaryMembership('GROWTH', { parentOrganizationId: 'parent-1' })], ORG_ID)
    ).toEqual({ status: 'not-eligible' });
  });

  it('forbids tutors, students, other orgs and a missing org id', () => {
    expect(resolveExtraStorageCheckoutAccess([primaryMembership('GROWTH', { roleId: 2 })], ORG_ID)).toEqual({
      status: 'forbidden'
    });
    expect(resolveExtraStorageCheckoutAccess([primaryMembership('GROWTH', { roleId: 3 })], ORG_ID)).toEqual({
      status: 'forbidden'
    });
    expect(resolveExtraStorageCheckoutAccess([primaryMembership('GROWTH')], 'other')).toEqual({ status: 'forbidden' });
    expect(resolveExtraStorageCheckoutAccess([primaryMembership('GROWTH')], null)).toEqual({ status: 'forbidden' });
  });
});

describe('buildAddonCheckoutUrl', () => {
  it('names the add-on, the org and where to return', () => {
    const url = new URL(buildAddonCheckoutUrl('extra-storage', ORG_ID, '/org/acme/media', 'https://app.test'));

    expect(url.pathname).toBe('/api/polar/addon');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      orgId: ORG_ID,
      addon: 'extra-storage',
      returnTo: '/org/acme/media'
    });
  });
});

describe('buildPolarPortalUrl', () => {
  it('points at the Polar portal route for the org', () => {
    const url = new URL(buildPolarPortalUrl(ORG_ID, 'https://app.test'));

    expect(url.origin).toBe('https://app.test');
    expect(url.pathname).toBe('/api/polar/portal');
    expect(Object.fromEntries(url.searchParams)).toEqual({ orgId: ORG_ID });
  });
});

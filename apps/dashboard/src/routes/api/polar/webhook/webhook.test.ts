import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  activateOrgPlan: vi.fn(),
  createOrgPlan: vi.fn(),
  updateOrgPlan: vi.fn(),
  getPlanForPolarProductId: vi.fn(),
  cancelOrgPlan: vi.fn(),
  revoke: vi.fn(),
  env: { POLAR_WEBHOOK_SECRET: 'whsec_test', POLAR_ACCESS_TOKEN: undefined as string | undefined }
}));

vi.mock('@polar-sh/sdk', () => ({
  Polar: class {
    subscriptions = { revoke: mocks.revoke };
  }
}));
vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('$env/dynamic/private', () => ({ env: mocks.env }));
vi.mock('$features/org/api/org-plan.server', () => ({
  OrgPlanApiServer: {
    activateOrgPlan: mocks.activateOrgPlan,
    updateOrgPlan: mocks.updateOrgPlan,
    createOrgPlan: mocks.createOrgPlan,
    cancelOrgPlan: mocks.cancelOrgPlan,
    markOrgPlanPastDue: vi.fn(),
    recordEarlyAdopterEvent: vi.fn()
  }
}));
vi.mock('$features/agent/api/credit-purchase.server', () => ({
  CreditPurchaseApiServer: { recordPurchase: vi.fn() }
}));
vi.mock('$lib/utils/functions/polar-webhook.server', async () => {
  const actual = await vi.importActual<typeof import('$lib/utils/functions/polar-webhook.server')>(
    '$lib/utils/functions/polar-webhook.server'
  );

  return { ...actual, verifyPolarWebhook: (body: string) => JSON.parse(body) };
});

vi.mock('@cio/utils/plans', async () => {
  const actual = await vi.importActual<typeof import('@cio/utils/plans')>('@cio/utils/plans');

  mocks.getPlanForPolarProductId.mockImplementation(actual.getPlanForPolarProductId);

  return { ...actual, getPlanForPolarProductId: mocks.getPlanForPolarProductId };
});

import { LEGACY_POLAR_PRODUCT_IDS, buildPolarProductPlanMap } from '@cio/utils/plans';
import { POST } from './+server';

const EA_MONTHLY_PRODUCT_ID = LEGACY_POLAR_PRODUCT_IDS.EARLY_ADOPTER.monthly;
const EA_YEARLY_PRODUCT_ID = LEGACY_POLAR_PRODUCT_IDS.EARLY_ADOPTER.yearly;

function subscriptionEvent(
  type: string,
  metadata: Record<string, unknown>,
  product: { productId?: string; nestedProductId?: string } = { productId: EA_MONTHLY_PRODUCT_ID }
) {
  return {
    type,
    data: {
      id: 'sub_1',
      status: 'active',
      customer_id: 'cus_1',
      checkout_id: 'chk_1',
      productId: product.productId,
      product: product.nestedProductId ? { id: product.nestedProductId } : undefined,
      metadata
    }
  };
}

function subscriptionUpdated(metadata: Record<string, unknown>, productId: string = EA_MONTHLY_PRODUCT_ID) {
  return subscriptionEvent('subscription.updated', metadata, { productId });
}

const ORG_METADATA = { orgId: 'org_1', triggeredBy: '2519' };

function deliver(payload: unknown) {
  return POST({
    request: new Request('https://app.classroomio.com/api/polar/webhook', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
  } as Parameters<typeof POST>[0]);
}

describe('POST /api/polar/webhook subscription.updated', () => {
  beforeEach(() => {
    mocks.activateOrgPlan.mockReset();
    mocks.activateOrgPlan.mockResolvedValue({ id: 'plan_1' });
  });

  it('activates the plan when triggeredBy was stored as a number', async () => {
    const response = await deliver(subscriptionUpdated({ orgId: 'org_1', orgSlug: 'acme', triggeredBy: 2519 }));

    expect(response.status).toBe(200);
    expect(mocks.activateOrgPlan).toHaveBeenCalledWith(
      expect.objectContaining({ orgId: 'org_1', triggeredBy: 2519, subscriptionId: 'sub_1' })
    );
  });

  it('activates the plan when triggeredBy was stored as a string', async () => {
    const response = await deliver(subscriptionUpdated({ orgId: 'org_1', triggeredBy: '2519' }));

    expect(response.status).toBe(200);
    expect(mocks.activateOrgPlan).toHaveBeenCalledWith(expect.objectContaining({ triggeredBy: 2519 }));
  });

  it('acknowledges without activating when triggeredBy is missing', async () => {
    const response = await deliver(subscriptionUpdated({ orgId: 'org_1' }));

    expect(response.status).toBe(200);
    expect(mocks.activateOrgPlan).not.toHaveBeenCalled();
  });
});

describe('POST /api/polar/webhook plan resolution', () => {
  beforeEach(() => {
    mocks.activateOrgPlan.mockReset();
    mocks.activateOrgPlan.mockResolvedValue({ id: 'plan_1' });
    mocks.createOrgPlan.mockReset();
    mocks.createOrgPlan.mockResolvedValue({ id: 'plan_1' });
  });

  it.each([
    ['monthly', EA_MONTHLY_PRODUCT_ID],
    ['yearly', EA_YEARLY_PRODUCT_ID]
  ])('keeps renewing a legacy Early Adopter %s subscription as Early Adopter', async (_interval, productId) => {
    await deliver(subscriptionUpdated(ORG_METADATA, productId));

    expect(mocks.activateOrgPlan).toHaveBeenCalledWith(expect.objectContaining({ planName: 'EARLY_ADOPTER' }));
  });

  it('acknowledges without activating a plan for an unknown product', async () => {
    const response = await deliver(subscriptionUpdated(ORG_METADATA, 'unknown-product'));

    expect(response.status).toBe(200);
    expect(mocks.activateOrgPlan).not.toHaveBeenCalled();
  });

  it('acknowledges without creating a plan when the event has no product', async () => {
    const response = await deliver(subscriptionEvent('subscription.created', ORG_METADATA, {}));

    expect(response.status).toBe(200);
    expect(mocks.createOrgPlan).not.toHaveBeenCalled();
  });

  it('reads the product from the nested product object when productId is absent', async () => {
    await deliver(subscriptionEvent('subscription.active', ORG_METADATA, { nestedProductId: EA_YEARLY_PRODUCT_ID }));

    expect(mocks.activateOrgPlan).toHaveBeenCalledWith(expect.objectContaining({ planName: 'EARLY_ADOPTER' }));
  });

  it.each([
    ['starter-monthly', 'STARTER'],
    ['growth-yearly', 'GROWTH'],
    ['scale-monthly', 'SCALE']
  ])('creates the plan the product %s bills for once its Polar ID is filled in', async (productId, planName) => {
    const filledInProducts = buildPolarProductPlanMap({
      STARTER: { monthly: 'starter-monthly', yearly: 'starter-yearly' },
      GROWTH: { monthly: 'growth-monthly', yearly: 'growth-yearly' },
      SCALE: { monthly: 'scale-monthly', yearly: 'scale-yearly' }
    });
    mocks.getPlanForPolarProductId.mockImplementationOnce((id: string) => filledInProducts.get(id) ?? null);

    await deliver(subscriptionEvent('subscription.created', ORG_METADATA, { productId }));

    expect(mocks.createOrgPlan).toHaveBeenCalledWith(
      expect.objectContaining({ orgId: 'org_1', planName, subscriptionId: 'sub_1' })
    );
  });
});

describe('POST /api/polar/webhook order.refunded', () => {
  beforeEach(() => {
    mocks.cancelOrgPlan.mockReset();
    mocks.revoke.mockReset();
    mocks.env.POLAR_ACCESS_TOKEN = 'polar_token';
  });

  const refundedPlanOrder = {
    type: 'order.refunded',
    data: {
      id: 'order_1',
      status: 'refunded',
      subscription_id: 'sub_1',
      product_id: '41cf4c35-b6a9-4739-8d6f-4f402d5e5d54',
      metadata: { orgId: 'org_1' }
    }
  };

  it('downgrades the organization and revokes the subscription', async () => {
    mocks.cancelOrgPlan.mockResolvedValue({ id: 'plan_1' });

    await deliver(refundedPlanOrder);

    expect(mocks.cancelOrgPlan).toHaveBeenCalledWith(expect.objectContaining({ subscriptionId: 'sub_1' }));
    expect(mocks.revoke).toHaveBeenCalledWith({ id: 'sub_1' });
  });

  it('is a no-op on a repeat delivery', async () => {
    mocks.cancelOrgPlan.mockResolvedValue(null);

    await deliver(refundedPlanOrder);
    await deliver(refundedPlanOrder);

    expect(mocks.cancelOrgPlan).toHaveBeenCalledTimes(2);
    expect(mocks.revoke).toHaveBeenCalledTimes(2);
  });

  it('ignores a refunded order that belongs to no plan', async () => {
    await deliver({ ...refundedPlanOrder, data: { ...refundedPlanOrder.data, product_id: 'unknown-product' } });

    expect(mocks.cancelOrgPlan).not.toHaveBeenCalled();
    expect(mocks.revoke).not.toHaveBeenCalled();
  });
});

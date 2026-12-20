import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  activateOrgPlan: vi.fn(),
  createOrgPlan: vi.fn(),
  updateOrgPlan: vi.fn(),
  syncAddon: vi.fn(),
  recordEarlyAdopterEvent: vi.fn(),
  getPlanForPolarProductId: vi.fn(),
  cancelOrgPlan: vi.fn(),
  revoke: vi.fn(),
  recordTranscriptionPurchase: vi.fn(),
  refundTranscriptionPurchase: vi.fn(),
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
    recordEarlyAdopterEvent: mocks.recordEarlyAdopterEvent
  }
}));
vi.mock('$features/org/api/org-addon.server', () => ({ OrgAddonApiServer: { sync: mocks.syncAddon } }));
vi.mock('$features/agent/api/credit-purchase.server', () => ({
  CreditPurchaseApiServer: { recordPurchase: vi.fn() }
}));
vi.mock('$features/settings/api/transcription-purchase.server', () => ({
  TranscriptionPurchaseApiServer: {
    recordPurchase: mocks.recordTranscriptionPurchase,
    refundPurchase: mocks.refundTranscriptionPurchase
  }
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

import { LEGACY_POLAR_PRODUCT_IDS, TRANSCRIPTION_PACKS, buildPolarProductPlanMap } from '@cio/utils/plans';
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

describe('POST /api/polar/webhook add-on subscriptions', () => {
  const ADDON_PRODUCT_METADATA = { feature: 'academies', amount: '1' };

  function addonEvent(
    type: string,
    overrides: Record<string, unknown> = {},
    productMetadata: object = ADDON_PRODUCT_METADATA
  ) {
    return {
      type,
      data: {
        id: 'sub_addon',
        status: 'active',
        productId: 'addon-product',
        seats: 2,
        currentPeriodEnd: '2027-01-13T00:00:00.000Z',
        metadata: { orgId: 'org_1', triggeredBy: '2519', kind: 'addon' },
        product: { id: 'addon-product', metadata: productMetadata },
        ...overrides
      }
    };
  }

  beforeEach(() => {
    mocks.syncAddon.mockReset();
    mocks.syncAddon.mockResolvedValue({ isActive: true, limitKey: 'academies', quantity: 2 });
    mocks.activateOrgPlan.mockReset();
    mocks.createOrgPlan.mockReset();
    mocks.updateOrgPlan.mockReset();
  });

  it('syncs an add-on subscription without touching the org plan', async () => {
    const response = await deliver(addonEvent('subscription.created'));

    expect(response.status).toBe(200);
    expect(mocks.syncAddon).toHaveBeenCalledWith(
      expect.objectContaining({
        orgId: 'org_1',
        subscriptionId: 'sub_addon',
        productId: 'addon-product',
        productMetadata: ADDON_PRODUCT_METADATA,
        seats: 2,
        status: 'active',
        currentPeriodEnd: '2027-01-13T00:00:00.000Z'
      })
    );
    expect(mocks.createOrgPlan).not.toHaveBeenCalled();
    expect(mocks.activateOrgPlan).not.toHaveBeenCalled();
    expect(mocks.updateOrgPlan).not.toHaveBeenCalled();
  });

  it('syncs a 1 TB storage add-on subscription with the storage product metadata', async () => {
    const storageMetadata = { feature: 'storageBytes', amount: '1099511627776' };

    const response = await deliver(
      addonEvent('subscription.created', { productId: 'storage-product', seats: 1 }, storageMetadata)
    );

    expect(response.status).toBe(200);
    expect(mocks.syncAddon).toHaveBeenCalledWith(
      expect.objectContaining({
        orgId: 'org_1',
        productId: 'storage-product',
        productMetadata: storageMetadata,
        seats: 1,
        status: 'active'
      })
    );
    expect(mocks.createOrgPlan).not.toHaveBeenCalled();
    expect(mocks.activateOrgPlan).not.toHaveBeenCalled();
  });

  it.each(['subscription.updated', 'subscription.canceled', 'subscription.past_due', 'subscription.uncanceled'])(
    'syncs %s for an add-on',
    async (type) => {
      await deliver(addonEvent(type));

      expect(mocks.syncAddon).toHaveBeenCalledTimes(1);
      expect(mocks.activateOrgPlan).not.toHaveBeenCalled();
    }
  );

  it('reports a revoked add-on to the API as revoked', async () => {
    await deliver(addonEvent('subscription.revoked', { status: 'canceled' }));

    expect(mocks.syncAddon).toHaveBeenCalledWith(expect.objectContaining({ status: 'revoked' }));
  });

  it('fails the delivery so Polar retries when the API rejects the sync', async () => {
    mocks.syncAddon.mockResolvedValue(null);

    await expect(deliver(addonEvent('subscription.created'))).rejects.toThrow('add-on sync');
  });

  it('acknowledges without syncing when the event has no org metadata', async () => {
    const response = await deliver(addonEvent('subscription.created', { metadata: {} }));

    expect(response.status).toBe(200);
    expect(mocks.syncAddon).not.toHaveBeenCalled();
  });

  it('does not treat a plan product as an add-on', async () => {
    mocks.activateOrgPlan.mockResolvedValue({ id: 'plan_1' });

    await deliver(
      addonEvent('subscription.updated', {
        productId: EA_MONTHLY_PRODUCT_ID,
        product: { id: EA_MONTHLY_PRODUCT_ID, metadata: {} }
      })
    );

    expect(mocks.syncAddon).not.toHaveBeenCalled();
    expect(mocks.activateOrgPlan).toHaveBeenCalled();
  });

  it('leaves Early Adopter claim handling to the claim branch', async () => {
    mocks.recordEarlyAdopterEvent.mockResolvedValue({ ok: true });

    await deliver(
      addonEvent('subscription.created', {
        metadata: { kind: 'early_adopter_claim' },
        customer: { email: 'a@b.co' }
      })
    );

    expect(mocks.syncAddon).not.toHaveBeenCalled();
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

describe('POST /api/polar/webhook transcription packs', () => {
  const PACK = TRANSCRIPTION_PACKS[1];
  const BUYER = '0b5f4c2e-6a0e-4c47-9a49-0e6f1f3f2a11';

  function packOrder(type: string, overrides: Record<string, unknown> = {}) {
    return {
      type,
      data: {
        id: 'order_pack_1',
        status: type === 'order.refunded' ? 'refunded' : 'paid',
        productId: PACK.productId,
        totalAmount: 1_000,
        currency: 'usd',
        metadata: { kind: 'transcription_pack', orgId: 'org_1', triggeredBy: BUYER, minutes: '99999' },
        ...overrides
      }
    };
  }

  beforeEach(() => {
    mocks.recordTranscriptionPurchase.mockReset();
    mocks.recordTranscriptionPurchase.mockResolvedValue({ recorded: true, minutes: PACK.minutes });
    mocks.refundTranscriptionPurchase.mockReset();
    mocks.refundTranscriptionPurchase.mockResolvedValue({ refunded: true });
  });

  it('records a paid pack by product id and ignores any minute count in the metadata', async () => {
    const response = await deliver(packOrder('order.paid'));

    expect(response.status).toBe(200);
    expect(mocks.recordTranscriptionPurchase).toHaveBeenCalledWith(
      expect.objectContaining({
        orgId: 'org_1',
        triggeredBy: BUYER,
        providerOrderId: 'order_pack_1',
        productId: PACK.productId,
        amountCents: 1_000
      })
    );
    expect(mocks.recordTranscriptionPurchase.mock.calls[0][0]).not.toHaveProperty('minutes');
  });

  it('does not treat an order for another product as a pack, whatever its metadata says', async () => {
    await deliver(packOrder('order.paid', { productId: 'some-other-product' }));

    expect(mocks.recordTranscriptionPurchase).not.toHaveBeenCalled();
  });

  it('fails the delivery so Polar retries when the API does not record the pack', async () => {
    mocks.recordTranscriptionPurchase.mockResolvedValue(null);

    await expect(deliver(packOrder('order.paid'))).rejects.toThrow('Transcription purchase record request failed');
  });

  it('takes the minutes back on a full refund only', async () => {
    await deliver(packOrder('order.refunded', { status: 'partially_refunded' }));
    expect(mocks.refundTranscriptionPurchase).not.toHaveBeenCalled();

    await deliver(packOrder('order.refunded'));
    expect(mocks.refundTranscriptionPurchase).toHaveBeenCalledWith({ providerOrderId: 'order_pack_1' });
  });
});

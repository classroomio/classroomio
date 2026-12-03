import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  activateOrgPlan: vi.fn(),
  updateOrgPlan: vi.fn(),
  env: { POLAR_WEBHOOK_SECRET: 'whsec_test' }
}));

vi.mock('$env/dynamic/private', () => ({ env: mocks.env }));
vi.mock('$features/org/api/org-plan.server', () => ({
  OrgPlanApiServer: {
    activateOrgPlan: mocks.activateOrgPlan,
    updateOrgPlan: mocks.updateOrgPlan,
    createOrgPlan: vi.fn(),
    cancelOrgPlan: vi.fn(),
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

import { POST } from './+server';

function subscriptionUpdated(metadata: Record<string, unknown>) {
  return {
    type: 'subscription.updated',
    data: {
      id: 'sub_1',
      status: 'active',
      customer_id: 'cus_1',
      checkout_id: 'chk_1',
      metadata
    }
  };
}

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

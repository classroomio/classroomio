import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  subscriptionsUpdate: vi.fn(),
  subscriptionsGet: vi.fn(),
  getPlanForPolarProductId: vi.fn(),
  getAccountOrganizations: vi.fn(),
  isPurchasableProductId: vi.fn(),
  env: { POLAR_ACCESS_TOKEN: 'token' as string | undefined }
}));

vi.mock('@polar-sh/sdk', () => ({
  Polar: class {
    subscriptions = { update: mocks.subscriptionsUpdate, get: mocks.subscriptionsGet };
  }
}));
vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('$env/dynamic/private', () => ({ env: mocks.env }));
vi.mock('$features/settings/api/billing.server', () => ({
  getAccountOrganizations: mocks.getAccountOrganizations
}));
vi.mock('@cio/utils/plans', async () => {
  const actual = await vi.importActual<typeof import('@cio/utils/plans')>('@cio/utils/plans');

  return {
    ...actual,
    isPurchasableProductId: mocks.isPurchasableProductId,
    getPlanForPolarProductId: mocks.getPlanForPolarProductId
  };
});

import { POST } from './+server';

const ORG_ID = 'org-1';
const ADMIN_ROLE = 1;
const TUTOR_ROLE = 2;

function organization(overrides: Record<string, unknown> = {}) {
  return {
    id: ORG_ID,
    roleId: ADMIN_ROLE,
    plans: [{ planName: 'EARLY_ADOPTER', isActive: true, provider: 'polar', subscriptionId: 'sub_ea' }],
    ...overrides
  };
}

function changePlan(body: unknown, user: unknown = { id: 'user-1' }, contentType = 'application/json') {
  return POST({
    request: new Request('https://app.classroomio.com/api/polar/change-plan', {
      method: 'POST',
      headers: { 'content-type': contentType },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    }),
    locals: { user },
    cookies: {}
  } as unknown as Parameters<typeof POST>[0]);
}

describe('POST /api/polar/change-plan', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.env.POLAR_ACCESS_TOKEN = 'token';
    mocks.isPurchasableProductId.mockImplementation((productId: unknown) =>
      ['growth-monthly', 'starter-monthly'].includes(productId as string)
    );
    mocks.getPlanForPolarProductId.mockImplementation((productId: string) =>
      productId === 'starter-monthly' ? { plan: 'STARTER' } : { plan: 'GROWTH' }
    );
    mocks.subscriptionsGet.mockResolvedValue({ id: 'sub_ea', productId: 'ea-monthly' });
    mocks.getAccountOrganizations.mockResolvedValue([organization()]);
    mocks.subscriptionsUpdate.mockResolvedValue({ id: 'sub_ea' });
  });

  it('moves the existing subscription to the new product instead of opening a second checkout', async () => {
    const response = await changePlan({ orgId: ORG_ID, productId: 'growth-monthly' });

    expect(response.status).toBe(200);
    expect(mocks.subscriptionsUpdate).toHaveBeenCalledWith({
      id: 'sub_ea',
      subscriptionUpdate: { productId: 'growth-monthly' }
    });
  });

  it('refuses to move a subscription to the product it is already on', async () => {
    mocks.subscriptionsGet.mockResolvedValue({ id: 'sub_ea', productId: 'growth-monthly' });

    const response = await changePlan({ orgId: ORG_ID, productId: 'growth-monthly' });

    expect(response.status).toBe(409);
    expect(mocks.subscriptionsUpdate).not.toHaveBeenCalled();
  });

  it('refuses a downgrade that was not explicitly confirmed', async () => {
    mocks.getAccountOrganizations.mockResolvedValue([
      organization({ plans: [{ planName: 'GROWTH', isActive: true, provider: 'polar', subscriptionId: 'sub_g' }] })
    ]);

    const response = await changePlan({ orgId: ORG_ID, productId: 'starter-monthly' });

    expect(response.status).toBe(409);
    expect(mocks.subscriptionsUpdate).not.toHaveBeenCalled();
  });

  it('applies a downgrade once it is confirmed', async () => {
    mocks.getAccountOrganizations.mockResolvedValue([
      organization({ plans: [{ planName: 'GROWTH', isActive: true, provider: 'polar', subscriptionId: 'sub_g' }] })
    ]);

    const response = await changePlan({ orgId: ORG_ID, productId: 'starter-monthly', confirmDowngrade: true });

    expect(response.status).toBe(200);
    expect(mocks.subscriptionsUpdate).toHaveBeenCalled();
  });

  it('rejects signed-out callers', async () => {
    const response = await changePlan({ orgId: ORG_ID, productId: 'growth-monthly' }, null);

    expect(response.status).toBe(401);
    expect(mocks.subscriptionsUpdate).not.toHaveBeenCalled();
  });

  it.each([
    ['a legacy Early Adopter product', 'a84d3a82-3259-4300-b2bf-dccb7bd7814c'],
    ['an unknown product', 'not-a-product'],
    ['a missing product', undefined]
  ])('rejects %s', async (_label, productId) => {
    const response = await changePlan({ orgId: ORG_ID, productId });

    expect(response.status).toBe(400);
    expect(mocks.subscriptionsUpdate).not.toHaveBeenCalled();
  });

  it('rejects a request that is not sent as JSON, so a cross-site form cannot submit it', async () => {
    const response = await changePlan({ orgId: ORG_ID, productId: 'growth-monthly' }, { id: 'user-1' }, 'text/plain');

    expect(response.status).toBe(415);
    expect(mocks.subscriptionsUpdate).not.toHaveBeenCalled();
  });

  it('rejects a body that is not JSON', async () => {
    const response = await changePlan('not json');

    expect(response.status).toBe(400);
  });

  it('only lets org admins change the plan', async () => {
    mocks.getAccountOrganizations.mockResolvedValue([organization({ roleId: TUTOR_ROLE })]);

    const response = await changePlan({ orgId: ORG_ID, productId: 'growth-monthly' });

    expect(response.status).toBe(403);
    expect(mocks.subscriptionsUpdate).not.toHaveBeenCalled();
  });

  it('never touches a subscription of an org the caller does not belong to', async () => {
    const response = await changePlan({ orgId: 'someone-elses-org', productId: 'growth-monthly' });

    expect(response.status).toBe(403);
    expect(mocks.subscriptionsUpdate).not.toHaveBeenCalled();
  });

  it('refuses when the org has no Polar subscription to change', async () => {
    mocks.getAccountOrganizations.mockResolvedValue([organization({ plans: [] })]);

    const response = await changePlan({ orgId: ORG_ID, productId: 'growth-monthly' });

    expect(response.status).toBe(409);
  });

  it('reports a Polar failure without claiming success', async () => {
    mocks.subscriptionsUpdate.mockRejectedValue(new Error('Polar down'));

    const response = await changePlan({ orgId: ORG_ID, productId: 'growth-monthly' });

    expect(response.status).toBe(502);
  });
});

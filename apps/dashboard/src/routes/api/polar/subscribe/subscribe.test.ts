import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  checkoutsCreate: vi.fn(),
  getAccountOrganizations: vi.fn(),
  env: { POLAR_ACCESS_TOKEN: 'token' as string | undefined }
}));

vi.mock('@polar-sh/sdk', () => ({
  Polar: class {
    checkouts = { create: mocks.checkoutsCreate };
  }
}));
vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('$env/dynamic/private', () => ({ env: mocks.env }));
vi.mock('$lib/utils/store/upgrade-modal', () => ({
  UPGRADE_PARAM: 'upgrade',
  UPGRADE_CONFIRMATION_PARAM: 'confirmation',
  UPGRADE_PLAN_PARAM: 'plan'
}));
vi.mock('$features/settings/api/billing.server', () => ({
  getAccountOrganizations: mocks.getAccountOrganizations
}));

import { GET } from './+server';

const ORG_ID = 'org-1';
const PRODUCT_ID = 'growth-monthly';

vi.mock('@cio/utils/plans', async () => {
  const actual = await vi.importActual<typeof import('@cio/utils/plans')>('@cio/utils/plans');

  return { ...actual, isPurchasableProductId: (id: unknown) => id === 'growth-monthly' };
});

function organization(overrides: Record<string, unknown> = {}) {
  return { id: ORG_ID, siteName: 'acme', memberId: 42, roleId: 1, plans: [], ...overrides };
}

function subscribe(query: Record<string, string>) {
  const url = new URL('https://app.classroomio.com/api/polar/subscribe');

  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);

  return GET({ url, locals: { user: { id: 'u1', email: 'a@acme.test' } }, cookies: {} } as unknown as Parameters<
    typeof GET
  >[0]);
}

describe('GET /api/polar/subscribe', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAccountOrganizations.mockResolvedValue([organization()]);
    mocks.checkoutsCreate.mockResolvedValue({ url: 'https://polar.example/checkout/1' });
  });

  it('opens a checkout with the member id from the session', async () => {
    const response = await subscribe({ orgId: ORG_ID, products: PRODUCT_ID });

    expect(response.status).toBe(303);
    expect(mocks.checkoutsCreate).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: { orgId: ORG_ID, orgSlug: 'acme', triggeredBy: '42' } })
    );
  });

  it('refuses a second checkout when the org already has a Polar subscription', async () => {
    mocks.getAccountOrganizations.mockResolvedValue([
      organization({ plans: [{ planName: 'GROWTH', isActive: true, provider: 'polar', subscriptionId: 'sub_1' }] })
    ]);

    const response = await subscribe({ orgId: ORG_ID, products: PRODUCT_ID });

    expect(response.status).toBe(409);
    expect(mocks.checkoutsCreate).not.toHaveBeenCalled();
  });

  it('refuses a checkout for a secondary organization', async () => {
    mocks.getAccountOrganizations.mockResolvedValue([organization({ parentOrganizationId: 'parent-1' })]);

    const response = await subscribe({ orgId: ORG_ID, products: PRODUCT_ID });

    expect(response.status).toBe(409);
    expect(mocks.checkoutsCreate).not.toHaveBeenCalled();
  });

  it('rejects non-admins and orgs the caller does not belong to', async () => {
    mocks.getAccountOrganizations.mockResolvedValue([organization({ roleId: 2 })]);

    expect((await subscribe({ orgId: ORG_ID, products: PRODUCT_ID })).status).toBe(403);
    expect((await subscribe({ orgId: 'other', products: PRODUCT_ID })).status).toBe(403);
    expect(mocks.checkoutsCreate).not.toHaveBeenCalled();
  });
});

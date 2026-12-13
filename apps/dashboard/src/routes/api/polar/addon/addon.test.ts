import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  checkoutsCreate: vi.fn(),
  getAccountOrganizations: vi.fn(),
  addonProductId: { value: 'addon-product' },
  env: { POLAR_ACCESS_TOKEN: 'token' as string | undefined }
}));

vi.mock('@polar-sh/sdk', () => ({
  Polar: class {
    checkouts = { create: mocks.checkoutsCreate };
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
    get EXTRA_ORGANIZATION_ADDON_PRODUCT_ID() {
      return mocks.addonProductId.value;
    }
  };
});

import { GET } from './+server';

const ORG_ID = 'org-1';

function organization(overrides: Record<string, unknown> = {}) {
  return {
    id: ORG_ID,
    siteName: 'acme',
    memberId: 42,
    roleId: 1,
    plans: [{ planName: 'GROWTH', isActive: true, provider: 'polar', subscriptionId: 'sub_1' }],
    ...overrides
  };
}

function buyAddon(query: Record<string, string>, user: unknown = { id: 'user-1', email: 'admin@acme.test' }) {
  const url = new URL('https://app.classroomio.com/api/polar/addon');

  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);

  return GET({ url, locals: { user }, cookies: {} } as unknown as Parameters<typeof GET>[0]);
}

describe('GET /api/polar/addon', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.addonProductId.value = 'addon-product';
    mocks.env.POLAR_ACCESS_TOKEN = 'token';
    mocks.getAccountOrganizations.mockResolvedValue([organization()]);
    mocks.checkoutsCreate.mockResolvedValue({ url: 'https://polar.example/checkout/1' });
  });

  it('opens a checkout for the add-on with the org and member taken from the session', async () => {
    const response = await buyAddon({ addon: 'extra-organization', orgId: ORG_ID, returnTo: '/org/acme/settings' });

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('https://polar.example/checkout/1');
    expect(mocks.checkoutsCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        products: ['addon-product'],
        successUrl: 'https://app.classroomio.com/org/acme/settings',
        metadata: { orgId: ORG_ID, orgSlug: 'acme', triggeredBy: '42', kind: 'addon' }
      })
    );
  });

  it('returns a clear error while the add-on product does not exist yet', async () => {
    mocks.addonProductId.value = '';

    const response = await buyAddon({ addon: 'extra-organization', orgId: ORG_ID });

    expect(response.status).toBe(503);
    expect(mocks.checkoutsCreate).not.toHaveBeenCalled();
  });

  it('rejects signed-out callers and unknown add-ons', async () => {
    expect((await buyAddon({ addon: 'extra-organization', orgId: ORG_ID }, null)).status).toBe(401);
    expect((await buyAddon({ addon: 'storage-pack', orgId: ORG_ID })).status).toBe(400);
    expect(mocks.checkoutsCreate).not.toHaveBeenCalled();
  });

  it('rejects tutors and orgs the caller is not an admin of', async () => {
    mocks.getAccountOrganizations.mockResolvedValue([organization({ roleId: 2 })]);

    expect((await buyAddon({ addon: 'extra-organization', orgId: ORG_ID })).status).toBe(403);
    expect((await buyAddon({ addon: 'extra-organization', orgId: 'someone-elses' })).status).toBe(403);
    expect(mocks.checkoutsCreate).not.toHaveBeenCalled();
  });

  it('rejects a plan that is limited to one academy', async () => {
    mocks.getAccountOrganizations.mockResolvedValue([
      organization({ plans: [{ planName: 'STARTER', isActive: true }] })
    ]);

    expect((await buyAddon({ addon: 'extra-organization', orgId: ORG_ID })).status).toBe(409);
    expect(mocks.checkoutsCreate).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAccountPrimary: vi.fn(),
  upsertOrganizationAddon: vi.fn()
}));

vi.mock('@cio/core/config/env', () => ({
  env: { PRIVATE_SERVER_KEY: 'server-key' }
}));
vi.mock('@cio/db/queries/account', () => ({ getAccountPrimary: mocks.getAccountPrimary }));
vi.mock('@cio/db/queries/limits', () => ({ upsertOrganizationAddon: mocks.upsertOrganizationAddon }));

import { EXTRA_ORGANIZATION_ADDON_PRODUCT_ID, EXTRA_STORAGE_ADDON_PRODUCT_ID } from '@cio/utils/plans';
import type { Context, Next } from 'hono';

import { Hono } from '@api/utils/hono';
import { internalAddonsRouter } from '@api/routes/internal/addons';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const PARENT_ID = '22222222-2222-4222-8222-222222222222';

const validBody = {
  orgId: ORG_ID,
  subscriptionId: 'sub-1',
  productId: EXTRA_ORGANIZATION_ADDON_PRODUCT_ID,
  productMetadata: { feature: 'academies', amount: '1' },
  seats: 2,
  status: 'active',
  currentPeriodEnd: '2027-01-01T00:00:00Z',
  payload: { id: 'sub-1' }
};

function syncRequest(headers: Record<string, string> = {}, body: unknown = validBody) {
  return internalAddonsRouter.request('/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });
}

describe('POST /internal/addons/sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAccountPrimary.mockResolvedValue({ id: PARENT_ID });
    mocks.upsertOrganizationAddon.mockImplementation(async (input) => ({ ...input }));
  });

  it('rejects a request with no server key', async () => {
    const response = await syncRequest();

    expect(response.status).toBe(401);
    expect(mocks.upsertOrganizationAddon).not.toHaveBeenCalled();
  });

  it('rejects a request with an invalid server key', async () => {
    const response = await syncRequest({ Authorization: 'Bearer wrong' });

    expect(response.status).toBe(401);
    expect(mocks.upsertOrganizationAddon).not.toHaveBeenCalled();
  });

  it('rejects a request authenticated only by a user session, an admin included', async () => {
    const app = new Hono()
      .use('*', async (c: Context, next: Next) => {
        c.set('user', { id: 'admin-1' });
        c.set('session', { id: 'session-1' });
        await next();
      })
      .route('/', internalAddonsRouter);

    const response = await app.request('/sync', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(validBody)
    });

    expect(response.status).toBe(401);
    expect(mocks.upsertOrganizationAddon).not.toHaveBeenCalled();
  });

  it('records the grant on the account root with the seat count as quantity', async () => {
    const response = await syncRequest({ Authorization: 'Bearer server-key' });

    expect(response.status).toBe(200);
    expect(mocks.upsertOrganizationAddon).toHaveBeenCalledWith(
      expect.objectContaining({
        orgId: PARENT_ID,
        subscriptionId: 'sub-1',
        limitKey: 'academies',
        amountPerUnit: 1,
        quantity: 2,
        isActive: true
      })
    );
    expect(await response.json()).toEqual({
      success: true,
      data: { isActive: true, limitKey: 'academies', quantity: 2 }
    });
  });

  it('records a 1 TB storage add-on as a storageBytes grant on the account root', async () => {
    const response = await syncRequest(
      { Authorization: 'Bearer server-key' },
      {
        ...validBody,
        productId: EXTRA_STORAGE_ADDON_PRODUCT_ID,
        productMetadata: { feature: 'storageBytes', amount: '1099511627776' }
      }
    );

    expect(response.status).toBe(200);
    expect(mocks.upsertOrganizationAddon).toHaveBeenCalledWith(
      expect.objectContaining({
        orgId: PARENT_ID,
        limitKey: 'storageBytes',
        amountPerUnit: 1099511627776,
        quantity: 2,
        isActive: true
      })
    );
  });

  it('keeps a past-due add-on active, as a past-due plan keeps its access', async () => {
    const response = await syncRequest({ Authorization: 'Bearer server-key' }, { ...validBody, status: 'past_due' });

    expect(response.status).toBe(200);
    expect(mocks.upsertOrganizationAddon).toHaveBeenCalledWith(expect.objectContaining({ isActive: true }));
  });

  it('refuses a product that is not a configured add-on even when its metadata grants a limit', async () => {
    const response = await syncRequest(
      { Authorization: 'Bearer server-key' },
      { ...validBody, productId: 'some-other-product' }
    );

    expect(response.status).toBe(400);
    expect(mocks.upsertOrganizationAddon).not.toHaveBeenCalled();
  });

  it('defaults to one unit and treats a non-active subscription as ended', async () => {
    const response = await syncRequest(
      { Authorization: 'Bearer server-key' },
      { ...validBody, seats: null, status: 'canceled' }
    );

    expect(response.status).toBe(200);
    expect(mocks.upsertOrganizationAddon).toHaveBeenCalledWith(
      expect.objectContaining({ quantity: 1, isActive: false })
    );
  });

  it('refuses a product whose metadata grants nothing known', async () => {
    const noMetadata = await syncRequest({ Authorization: 'Bearer server-key' }, { ...validBody, productMetadata: {} });
    const unknownKey = await syncRequest(
      { Authorization: 'Bearer server-key' },
      { ...validBody, productMetadata: { feature: 'adminAccess', amount: '1' } }
    );

    expect(noMetadata.status).toBe(400);
    expect(unknownKey.status).toBe(400);
    expect(mocks.upsertOrganizationAddon).not.toHaveBeenCalled();
  });

  it('refuses to move a subscription that belongs to another organization', async () => {
    mocks.upsertOrganizationAddon.mockResolvedValue(null);

    const response = await syncRequest({ Authorization: 'Bearer server-key' });

    expect(response.status).toBe(409);
  });
});

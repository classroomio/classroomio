import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  recordTranscriptionPurchase: vi.fn(),
  refundTranscriptionPurchase: vi.fn()
}));

vi.mock('@cio/core/config/env', () => ({
  env: { PRIVATE_SERVER_KEY: 'server-key' }
}));

vi.mock('@cio/core/services/transcription/transcription-minutes', () => ({
  getTranscriptionHistory: vi.fn(),
  getTranscriptionSummary: vi.fn(),
  setTranscriptionEnabled: vi.fn(),
  recordTranscriptionPurchase: mocks.recordTranscriptionPurchase,
  refundTranscriptionPurchase: mocks.refundTranscriptionPurchase
}));

import type { Context, Next } from 'hono';

import { Hono } from '@api/utils/hono';
import { organizationTranscriptionRouter } from '@api/routes/organization/transcription';

const validBody = {
  orgId: '11111111-1111-4111-8111-111111111111',
  providerOrderId: 'order-1',
  productId: 'product-1',
  amountCents: 1_000,
  currency: 'USD'
};

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return organizationTranscriptionRouter.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });
}

function sessionApp(roleId: number) {
  return new Hono()
    .use('*', async (c: Context, next: Next) => {
      c.set('user', { id: 'user-1' });
      c.set('session', { id: 'session-1' });
      c.set('orgRoleId' as never, roleId as never);
      await next();
    })
    .route('/', organizationTranscriptionRouter);
}

describe('transcription purchase routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.recordTranscriptionPurchase.mockResolvedValue({ recorded: true, minutes: 600 });
    mocks.refundTranscriptionPurchase.mockResolvedValue({ refunded: true });
  });

  it.each(['/purchase', '/refund'])('rejects %s without the server key', async (path) => {
    const response = await post(path, validBody);

    expect(response.status).toBe(401);
    expect(mocks.recordTranscriptionPurchase).not.toHaveBeenCalled();
    expect(mocks.refundTranscriptionPurchase).not.toHaveBeenCalled();
  });

  it.each(['/purchase', '/refund'])('rejects %s with a wrong server key', async (path) => {
    const response = await post(path, validBody, { Authorization: 'Bearer wrong' });

    expect(response.status).toBe(401);
  });

  it.each([
    { role: 'admin', roleId: 1 },
    { role: 'tutor', roleId: 2 },
    { role: 'student', roleId: 3 }
  ])('rejects a $role session on both routes', async ({ roleId }) => {
    const app = sessionApp(roleId);

    for (const path of ['/purchase', '/refund']) {
      const response = await app.request(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cio-org-id': validBody.orgId },
        body: JSON.stringify(validBody)
      });

      expect(response.status).toBe(401);
    }

    expect(mocks.recordTranscriptionPurchase).not.toHaveBeenCalled();
    expect(mocks.refundTranscriptionPurchase).not.toHaveBeenCalled();
  });

  it('records a purchase for the server key', async () => {
    const response = await post('/purchase', validBody, { Authorization: 'Bearer server-key' });

    expect(response.status).toBe(200);
    expect(mocks.recordTranscriptionPurchase).toHaveBeenCalledWith({ ...validBody, triggeredBy: null });
  });

  it('does not accept a minute count from the body', async () => {
    await post('/purchase', { ...validBody, minutes: 99_999 }, { Authorization: 'Bearer server-key' });

    expect(mocks.recordTranscriptionPurchase.mock.calls[0][0]).not.toHaveProperty('minutes');
  });

  it('refunds for the server key', async () => {
    const response = await post('/refund', { providerOrderId: 'order-1' }, { Authorization: 'Bearer server-key' });

    expect(response.status).toBe(200);
    expect(mocks.refundTranscriptionPurchase).toHaveBeenCalledWith('order-1');
  });
});

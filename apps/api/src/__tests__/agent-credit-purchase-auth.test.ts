import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  recordCreditPurchase: vi.fn(),
  refundCreditPurchase: vi.fn()
}));

vi.mock('@cio/core/config/env', () => ({
  env: { PRIVATE_SERVER_KEY: 'server-key' }
}));

vi.mock('@api/services/agent/credit-purchase', () => ({
  recordCreditPurchase: mocks.recordCreditPurchase,
  refundCreditPurchase: mocks.refundCreditPurchase
}));

import type { Context, Next } from 'hono';

import { Hono } from '@api/utils/hono';
import { agentCreditsPurchaseRouter } from '@api/routes/agent/credits-purchase';

const validBody = {
  orgId: '11111111-1111-4111-8111-111111111111',
  providerOrderId: 'order-1',
  tokens: 1000,
  quantity: 1,
  unitPriceCents: 0,
  currency: 'USD'
};

function purchaseRequest(headers: Record<string, string> = {}, body: unknown = validBody) {
  return agentCreditsPurchaseRouter.request('/credits/purchase', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });
}

describe('POST /agent/credits/purchase authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.recordCreditPurchase.mockResolvedValue({ id: 1 });
  });

  it('rejects a request with no server key', async () => {
    const response = await purchaseRequest();

    expect(response.status).toBe(401);
    expect(mocks.recordCreditPurchase).not.toHaveBeenCalled();
  });

  it('rejects a request with an invalid server key', async () => {
    const response = await purchaseRequest({ Authorization: 'Bearer wrong' });

    expect(response.status).toBe(401);
    expect(mocks.recordCreditPurchase).not.toHaveBeenCalled();
  });

  it('rejects a request authenticated only by a user session', async () => {
    const app = new Hono()
      .use('*', async (c: Context, next: Next) => {
        c.set('user', { id: 'user-1' });
        c.set('session', { id: 'session-1' });
        await next();
      })
      .route('/', agentCreditsPurchaseRouter);

    const response = await app.request('/credits/purchase', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(validBody)
    });

    expect(response.status).toBe(401);
    expect(mocks.recordCreditPurchase).not.toHaveBeenCalled();
  });

  it('records the purchase for a valid server key', async () => {
    const response = await purchaseRequest({ Authorization: 'Bearer server-key' });

    expect(response.status).toBe(200);
    expect(mocks.recordCreditPurchase).toHaveBeenCalledWith(validBody);
  });

  it('rejects an invalid body even with a valid server key', async () => {
    const response = await purchaseRequest({ Authorization: 'Bearer server-key' }, { ...validBody, tokens: 0 });

    expect(response.status).toBe(400);
    expect(mocks.recordCreditPurchase).not.toHaveBeenCalled();
  });
});

describe('POST /agent/credits/refund authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.refundCreditPurchase.mockResolvedValue({ refunded: true });
  });

  function refundRequest(headers: Record<string, string> = {}, body: unknown = { providerOrderId: 'order-1' }) {
    return agentCreditsPurchaseRouter.request('/credits/refund', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body)
    });
  }

  it('rejects a request with no server key', async () => {
    const response = await refundRequest();

    expect(response.status).toBe(401);
    expect(mocks.refundCreditPurchase).not.toHaveBeenCalled();
  });

  it('rejects a request authenticated only by a user session', async () => {
    const app = new Hono()
      .use('*', async (c: Context, next: Next) => {
        c.set('user', { id: 'user-1' });
        c.set('session', { id: 'session-1' });
        await next();
      })
      .route('/', agentCreditsPurchaseRouter);

    const response = await app.request('/credits/refund', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ providerOrderId: 'order-1' })
    });

    expect(response.status).toBe(401);
    expect(mocks.refundCreditPurchase).not.toHaveBeenCalled();
  });

  it('refunds the order for a valid server key', async () => {
    const response = await refundRequest({ Authorization: 'Bearer server-key' });

    expect(response.status).toBe(200);
    expect(mocks.refundCreditPurchase).toHaveBeenCalledWith('order-1');
  });
});

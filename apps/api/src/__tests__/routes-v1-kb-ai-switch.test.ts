import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';
import { Hono } from '@api/utils/hono';

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  isKbAiEnabled: vi.fn(),
  rateLimiter: vi.fn(),
  askPublicApiKbService: vi.fn(),
  searchPublicApiKbPagesService: vi.fn()
}));

vi.mock('@hono/node-server/conninfo', () => ({
  getConnInfo: () => ({ remote: { address: '127.0.0.1' } })
}));

vi.mock('@api/utils/kb-ai', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/utils/kb-ai')>()),
  isKbAiEnabled: mocks.isKbAiEnabled
}));

vi.mock('@api/middlewares/rate-limiter', async (importOriginal) => {
  const original = await importOriginal<typeof import('@api/middlewares/rate-limiter')>();
  const countedLimiter = async (_c: Context, next: Next) => {
    mocks.rateLimiter();
    await next();
  };

  return {
    ...original,
    createAuthenticationFailureRateLimiter: () => async (_c: Context, next: Next) => next(),
    createRateLimiter: () => countedLimiter
  };
});

vi.mock('@api/services/organization/automation-key', () => ({
  authenticateOrganizationApiKeyService: mocks.authenticate,
  organizationApiKeyHasScopes: (keyScopes: string[], requiredScopes: string[]) =>
    requiredScopes.every((scope) => keyScopes.includes(scope)),
  touchOrganizationApiKeyLastUsedService: vi.fn(async () => undefined)
}));

vi.mock('@api/services/organization/automation-usage', () => ({
  reserveMcpAutomationUsage: vi.fn(async () => 'usage-1'),
  completeMcpAutomationUsage: vi.fn(async () => undefined),
  releaseMcpAutomationUsage: vi.fn(async () => undefined)
}));

vi.mock('@api/services/v1/kb', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/services/v1/kb')>()),
  askPublicApiKbService: mocks.askPublicApiKbService,
  searchPublicApiKbPagesService: mocks.searchPublicApiKbPagesService
}));

import { reserveMcpAutomationUsage } from '@api/services/organization/automation-usage';
import { v1Router } from '@api/routes/v1';

const app = new Hono().route('/public-api/v1', v1Router);

function requestAs(type: 'mcp' | 'api', method: string, path: string, body?: unknown) {
  mocks.authenticate.mockResolvedValue({
    id: `${type}-key`,
    organizationId: 'org-1',
    createdByProfileId: 'actor-1',
    type,
    scopes: ['kb:read', 'kb:write']
  });

  return app.request(`/public-api/v1${path}`, {
    method,
    headers: { Authorization: 'Bearer cio_key', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.askPublicApiKbService.mockResolvedValue({ answered: true });
  mocks.searchPublicApiKbPagesService.mockResolvedValue([]);
});

describe('POST /public-api/v1/kb/ask with KB_AI_ENABLED off', () => {
  beforeEach(() => {
    mocks.isKbAiEnabled.mockReturnValue(false);
  });

  it.each(['api', 'mcp'] as const)(
    'refuses a %s key with KB_AI_DISABLED before rate limits, MCP credits or the model',
    async (type) => {
      const response = await requestAs(type, 'POST', '/kb/ask', { question: 'How do refunds work?' });

      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ success: false, code: 'KB_AI_DISABLED' });
      expect(mocks.rateLimiter).not.toHaveBeenCalled();
      expect(reserveMcpAutomationUsage).not.toHaveBeenCalled();
      expect(mocks.askPublicApiKbService).not.toHaveBeenCalled();
    }
  );

  it('refuses the trailing-slash form too', async () => {
    const response = await requestAs('api', 'POST', '/kb/ask/', { question: 'How do refunds work?' });

    expect(response.status).toBe(403);
    expect(mocks.askPublicApiKbService).not.toHaveBeenCalled();
  });

  it('keeps plain keyword search', async () => {
    const response = await requestAs('api', 'GET', '/kb/search?q=refund');

    expect(response.status).toBe(200);
    expect(mocks.searchPublicApiKbPagesService).toHaveBeenCalledOnce();
  });
});

describe('POST /public-api/v1/kb/ask with KB_AI_ENABLED on', () => {
  it('answers the question', async () => {
    mocks.isKbAiEnabled.mockReturnValue(true);

    const response = await requestAs('api', 'POST', '/kb/ask', { question: 'How do refunds work?' });

    expect(response.status).toBe(200);
    expect(mocks.askPublicApiKbService).toHaveBeenCalledOnce();
  });
});

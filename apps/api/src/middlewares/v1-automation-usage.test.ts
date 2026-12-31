import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';
import { Hono } from '@api/utils/hono';
import { AppError } from '@api/utils/errors';
import { getMcpAutomationCategory } from '@cio/utils/plans';
import { ORG_ANALYTICS_PAGE, ORG_ANALYTICS_TOOLS } from '@cio/utils/constants/analytics-pages';

const mocks = vi.hoisted(() => ({
  reserve: vi.fn(),
  complete: vi.fn(),
  release: vi.fn(),
  handler: vi.fn()
}));

vi.mock('@api/services/organization/automation-usage', () => ({
  reserveMcpAutomationUsage: mocks.reserve,
  completeMcpAutomationUsage: mocks.complete,
  releaseMcpAutomationUsage: mocks.release
}));

import {
  MCP_V1_ROUTE_TOOL_MAP,
  resolveMcpToolNameForRequest,
  v1AutomationUsageMiddleware
} from './v1-automation-usage';

const injectAutomationKey = async (c: Context, next: Next) => {
  c.set('automationKey', { id: 'key-id', organizationId: 'org-id', type: 'mcp' } as never);
  await next();
};

const injectApiKey = async (c: Context, next: Next) => {
  c.set('automationKey', { id: 'api-key-id', organizationId: 'org-id', type: 'api' } as never);
  await next();
};

const injectZapierKey = async (c: Context, next: Next) => {
  c.set('automationKey', { id: 'zapier-key-id', organizationId: 'org-id', type: 'zapier' } as never);
  await next();
};

function buildApp() {
  return buildAppWith(injectAutomationKey);
}

function buildAppWith(injectKey: (c: Context, next: Next) => Promise<void>) {
  return new Hono()
    .use('*', injectKey)
    .use('*', v1AutomationUsageMiddleware)
    .post('/public-api/v1/cohorts/:cohortId/goals', (c) => {
      mocks.handler();
      return c.json({ success: true }, 201);
    })
    .post('/public-api/v1/cohorts/:cohortId/members', (c) => c.json({ success: false }, 400))
    .get('/public-api/v1/courses/:courseId', (c) => c.json({ success: true }, 200))
    .get('/public-api/v1/courses', (c) => c.json({ success: true }, 200))
    .post(`/public-api/v1/analytics/${ORG_ANALYTICS_PAGE.slug}/query`, (c) => c.json({ success: true }, 200));
}

describe('v1AutomationUsageMiddleware', () => {
  beforeEach(() => {
    mocks.reserve.mockReset().mockResolvedValue('reservation-id');
    mocks.complete.mockReset().mockResolvedValue(undefined);
    mocks.release.mockReset().mockResolvedValue(undefined);
    mocks.handler.mockReset();
  });

  it('reserves a slot before the handler and completes it with the mapped tool and its credit cost', async () => {
    const response = await buildApp().request('/public-api/v1/cohorts/cohort-id/goals', { method: 'POST' });

    expect(response.status).toBe(201);
    expect(mocks.reserve).toHaveBeenCalledWith(expect.objectContaining({ id: 'key-id' }), 'write', 'pending POST');
    expect(mocks.reserve.mock.invocationCallOrder[0]).toBeLessThan(mocks.handler.mock.invocationCallOrder[0]!);
    expect(mocks.complete).toHaveBeenCalledWith('reservation-id', 'create_cohort_goal', 1);
    expect(mocks.release).not.toHaveBeenCalled();
  });

  it('releases the reservation when the request fails, so failed calls do not count', async () => {
    const response = await buildApp().request('/public-api/v1/cohorts/cohort-id/members', { method: 'POST' });

    expect(response.status).toBe(400);
    expect(mocks.release).toHaveBeenCalledWith('reservation-id');
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it('returns 429 without running the handler when the limit is reached', async () => {
    mocks.reserve.mockRejectedValue(
      new AppError('Automation rate limit exceeded', 'AUTOMATION_RATE_LIMIT_EXCEEDED', 429)
    );

    const response = await buildApp().request('/public-api/v1/cohorts/cohort-id/goals', { method: 'POST' });

    expect(response.status).toBe(429);
    expect(mocks.handler).not.toHaveBeenCalled();
  });

  it('fails closed with 503 when the limiter cannot record the request', async () => {
    mocks.reserve.mockRejectedValue(new Error('connection refused'));

    const response = await buildApp().request('/public-api/v1/cohorts/cohort-id/goals', { method: 'POST' });

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'AUTOMATION_USAGE_UNAVAILABLE' });
    expect(mocks.handler).not.toHaveBeenCalled();
  });

  it('still returns the response when completing the reservation fails; the slot stays counted', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.complete.mockRejectedValue(new Error('write failed'));

    const response = await buildApp().request('/public-api/v1/cohorts/cohort-id/goals', { method: 'POST' });

    expect(response.status).toBe(201);
    expect(mocks.release).not.toHaveBeenCalled();
  });

  it('resolves the full route pattern when routers are nested like the real v1 router', async () => {
    const goalsRouter = new Hono().post('/:goalId/archive', (c) => c.json({ success: true }, 200));
    const cohortsRouter = new Hono().route('/:cohortId/goals', goalsRouter);
    const v1Router = new Hono()
      .use('*', injectAutomationKey)
      .use('*', v1AutomationUsageMiddleware)
      .route('/cohorts', cohortsRouter);
    const app = new Hono().route('/public-api/v1', v1Router);

    const response = await app.request('/public-api/v1/cohorts/cohort-id/goals/goal-id/archive', { method: 'POST' });

    expect(response.status).toBe(200);
    expect(mocks.complete).toHaveBeenCalledWith('reservation-id', 'archive_cohort_goal', 1);
  });

  it('falls back to the method+route action with zero credits for an unmapped route', async () => {
    const response = await buildApp().request('/public-api/v1/courses/c1', { method: 'GET' });

    expect(response.status).toBe(200);
    expect(mocks.reserve).toHaveBeenCalledWith(expect.anything(), 'read', 'pending GET');
    expect(mocks.complete).toHaveBeenCalledWith('reservation-id', 'GET /public-api/v1/courses/:courseId', 0);
  });

  it('reserves HEAD as a read, matching publicApiScopesMiddleware', async () => {
    await buildApp().request('/public-api/v1/courses/c1', { method: 'HEAD' });

    expect(mocks.reserve).toHaveBeenCalledWith(expect.objectContaining({ id: 'key-id' }), 'read', 'pending HEAD');
  });

  it('reserves every mapped tool under its own category, the one getMcpAutomationCategory returns for it', () => {
    for (const [routePath, methods] of Object.entries(MCP_V1_ROUTE_TOOL_MAP)) {
      for (const [method, toolName] of Object.entries(methods)) {
        const requestPath = routePath.replace(/:[a-zA-Z]+/g, 'placeholder');

        expect([method, getMcpAutomationCategory(resolveMcpToolNameForRequest(method, requestPath)!)]).toEqual([
          method,
          getMcpAutomationCategory(toolName!)
        ]);

        expect(resolveMcpToolNameForRequest(method, requestPath)).toBe(toolName);
      }
    }
  });

  it("meters the key creator's enrolled feed as list_my_enrollments, a free read", () => {
    expect(resolveMcpToolNameForRequest('GET', '/public-api/v1/enrolled')).toBe('list_my_enrollments');
    expect(getMcpAutomationCategory('list_my_enrollments')).toBe('read');
  });

  it('bills every GET route as a read', () => {
    for (const [routePath, methods] of Object.entries(MCP_V1_ROUTE_TOOL_MAP)) {
      for (const [method, toolName] of Object.entries(methods)) {
        if (method !== 'GET') continue;

        expect([routePath, getMcpAutomationCategory(toolName!)]).toEqual([routePath, 'read']);
      }
    }
  });

  it('bills a read only through GET, except the analytics query', () => {
    const readTools = Object.entries(MCP_V1_ROUTE_TOOL_MAP).flatMap(([routePath, methods]) =>
      Object.entries(methods)
        .filter(([, toolName]) => getMcpAutomationCategory(toolName!) === 'read')
        .map(([method, toolName]) => `${method} ${routePath} ${toolName}`)
    );

    expect(readTools).toContain(
      `POST /public-api/v1/analytics/${ORG_ANALYTICS_PAGE.slug}/query ${ORG_ANALYTICS_TOOLS.query}`
    );

    for (const entry of readTools) {
      if (entry.endsWith(ORG_ANALYTICS_TOOLS.query)) continue;

      expect(entry.startsWith('GET')).toBe(true);
    }
  });

  it('reserves the analytics query as a read even though it is a POST', async () => {
    const response = await buildApp().request(`/public-api/v1/analytics/${ORG_ANALYTICS_PAGE.slug}/query`, {
      method: 'POST'
    });

    expect(response.status).toBe(200);
    expect(mocks.reserve).toHaveBeenCalledWith(expect.objectContaining({ id: 'key-id' }), 'read', 'pending POST');
  });
});

describe('v1AutomationUsageMiddleware with public API keys', () => {
  beforeEach(() => {
    mocks.reserve.mockReset().mockResolvedValue('reservation-id');
    mocks.complete.mockReset().mockResolvedValue(undefined);
    mocks.release.mockReset().mockResolvedValue(undefined);
    mocks.handler.mockReset();
  });

  it('meters an API key read against the plan', async () => {
    const response = await buildAppWith(injectApiKey).request('/public-api/v1/courses/c1', { method: 'GET' });

    expect(response.status).toBe(200);
    expect(mocks.reserve).toHaveBeenCalledWith(expect.objectContaining({ id: 'api-key-id' }), 'read', 'pending GET');
    expect(mocks.complete).toHaveBeenCalledWith('reservation-id', 'GET /public-api/v1/courses/:courseId', 0);
  });

  it('bills an API key write as a write with no credits, on a mapped MCP route', async () => {
    const response = await buildAppWith(injectApiKey).request('/public-api/v1/cohorts/cohort-id/goals', {
      method: 'POST'
    });

    expect(response.status).toBe(201);
    expect(mocks.reserve).toHaveBeenCalledWith(expect.objectContaining({ id: 'api-key-id' }), 'write', 'pending POST');
    expect(mocks.complete).toHaveBeenCalledWith('reservation-id', 'POST /public-api/v1/cohorts/:cohortId/goals', 0);
  });

  it('meters a Zapier connection like any other public API key', async () => {
    await buildAppWith(injectZapierKey).request('/public-api/v1/courses/c1', { method: 'GET' });

    expect(mocks.reserve).toHaveBeenCalledWith(expect.objectContaining({ id: 'zapier-key-id' }), 'read', 'pending GET');
  });

  it('returns 429 for an API key over the plan limit', async () => {
    mocks.reserve.mockRejectedValue(
      new AppError('Automation rate limit exceeded', 'AUTOMATION_RATE_LIMIT_EXCEEDED', 429)
    );

    const response = await buildAppWith(injectApiKey).request('/public-api/v1/courses/c1', { method: 'GET' });

    expect(response.status).toBe(429);
    expect(mocks.handler).not.toHaveBeenCalled();
  });

  it('releases the API key reservation when the request fails', async () => {
    const response = await buildAppWith(injectApiKey).request('/public-api/v1/cohorts/cohort-id/members', {
      method: 'POST'
    });

    expect(response.status).toBe(400);
    expect(mocks.release).toHaveBeenCalledWith('reservation-id');
    expect(mocks.complete).not.toHaveBeenCalled();
  });
});

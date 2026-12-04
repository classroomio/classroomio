import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';
import { Hono } from '@api/utils/hono';

const mocks = vi.hoisted(() => ({ authenticate: vi.fn() }));

vi.mock('@hono/node-server/conninfo', () => ({
  getConnInfo: () => ({ remote: { address: '127.0.0.1' } })
}));

vi.mock('@api/middlewares/rate-limiter', () => ({
  createAuthenticationFailureRateLimiter: () => async (_c: Context, next: Next) => next(),
  createRateLimiter: () => async (_c: Context, next: Next) => next()
}));

vi.mock('@api/services/organization/automation-key', () => ({
  authenticateOrganizationApiKeyService: mocks.authenticate,
  organizationApiKeyHasScopes: (keyScopes: string[], requiredScopes: string[]) =>
    requiredScopes.every((scope) => keyScopes.includes(scope)),
  touchOrganizationApiKeyLastUsedService: vi.fn()
}));

vi.mock('@api/services/v1/organization/course-build', () => ({
  getPublicApiCourseBuildService: vi.fn(),
  retryPublicApiCourseBuildService: vi.fn()
}));

vi.mock('@api/services/organization/automation-usage', () => ({
  reserveMcpAutomationUsage: vi.fn(),
  completeMcpAutomationUsage: vi.fn(),
  releaseMcpAutomationUsage: vi.fn()
}));

import {
  getPublicApiCourseBuildService,
  retryPublicApiCourseBuildService
} from '@api/services/v1/organization/course-build';
import {
  completeMcpAutomationUsage,
  releaseMcpAutomationUsage,
  reserveMcpAutomationUsage
} from '@api/services/organization/automation-usage';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { v1Router } from '@api/routes/v1';

const BUILD = {
  id: '11111111-1111-4111-8111-111111111111',
  status: 'FAILED',
  stage: 'reading',
  createdAt: '2026-12-01 10:00:00+00',
  finishedAt: '2026-12-01 10:05:00+00',
  gateReason: null,
  sources: [],
  courses: []
};
const NEW_BUILD = { id: '22222222-2222-4222-8222-222222222222' };

const app = new Hono().route('/public-api/v1', v1Router);

const requestAs = (type: 'mcp' | 'api', scopes: string[], method: 'GET' | 'POST') => {
  mocks.authenticate.mockResolvedValue({
    id: `${type}-key`,
    organizationId: 'org-1',
    createdByProfileId: 'actor-1',
    type,
    scopes
  });
  const path = method === 'GET' ? '/organization/course-build' : '/organization/course-build/retry';

  return app.request(`/public-api/v1${path}`, {
    method,
    headers: { Authorization: 'Bearer cio_mcp_test' }
  });
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(reserveMcpAutomationUsage).mockResolvedValue('usage-1');
  vi.mocked(completeMcpAutomationUsage).mockResolvedValue(undefined);
  vi.mocked(releaseMcpAutomationUsage).mockResolvedValue(undefined);
  vi.mocked(getPublicApiCourseBuildService).mockResolvedValue(BUILD as never);
  vi.mocked(retryPublicApiCourseBuildService).mockResolvedValue(NEW_BUILD);
});

describe('GET /public-api/v1/organization/course-build', () => {
  it('returns the latest build as the key creator', async () => {
    const response = await requestAs('api', ['public_api:*'], 'GET');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: BUILD });
    expect(getPublicApiCourseBuildService).toHaveBeenCalledWith('org-1', 'actor-1');
  });

  it('returns null when the organization has no build', async () => {
    vi.mocked(getPublicApiCourseBuildService).mockResolvedValue(null);

    const response = await requestAs('api', ['public_api:*'], 'GET');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: null });
  });

  it('passes on a 403 for a creator who is not an org admin', async () => {
    vi.mocked(getPublicApiCourseBuildService).mockRejectedValue(
      new AppError('Automation actor must be an organization admin', ErrorCodes.ORG_TEAM_NOT_AUTHORIZED, 403)
    );

    const response = await requestAs('api', ['public_api:*'], 'GET');

    expect(response.status).toBe(403);
  });
});

describe('POST /public-api/v1/organization/course-build/retry', () => {
  it('starts a new build and returns its id', async () => {
    const response = await requestAs('api', ['public_api:*'], 'POST');

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ success: true, data: NEW_BUILD });
    expect(retryPublicApiCourseBuildService).toHaveBeenCalledWith('org-1', 'actor-1');
  });

  it.each([
    ['there is no build', new AppError('No course build to retry', ErrorCodes.NOT_FOUND, 404), 404],
    ['a build is running', new AppError('A course build is running', ErrorCodes.CONFLICT, 409), 409],
    [
      'the daily cap is reached',
      new AppError('Too many course builds today', ErrorCodes.COURSE_BUILD_RETRY_LIMIT, 429),
      429
    ]
  ])('passes on the service error when %s', async (_label, error, status) => {
    vi.mocked(retryPublicApiCourseBuildService).mockRejectedValue(error);

    const response = await requestAs('api', ['public_api:*'], 'POST');

    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ success: false, code: error.code });
  });
});

describe('MCP keys on the course-build routes', () => {
  it('meters get_course_build_status at 0 credits with organization:read', async () => {
    const response = await requestAs('mcp', ['organization:read'], 'GET');

    expect(response.status).toBe(200);
    expect(completeMcpAutomationUsage).toHaveBeenCalledWith('usage-1', 'get_course_build_status', 0);
  });

  it('meters retry_course_build at 1 credit with organization:write', async () => {
    const response = await requestAs('mcp', ['organization:read', 'organization:write'], 'POST');

    expect(response.status).toBe(201);
    expect(completeMcpAutomationUsage).toHaveBeenCalledWith('usage-1', 'retry_course_build', 1);
  });

  it('refuses a retry from a key with only organization:read before the handler runs', async () => {
    const response = await requestAs('mcp', ['organization:read'], 'POST');

    expect(response.status).toBe(403);
    expect(retryPublicApiCourseBuildService).not.toHaveBeenCalled();
  });

  it.each(['GET', 'POST'] as const)('refuses a %s from a key with only course scopes', async (method) => {
    const response = await requestAs('mcp', ['course:read', 'course:write'], method);

    expect(response.status).toBe(403);
    expect(getPublicApiCourseBuildService).not.toHaveBeenCalled();
    expect(retryPublicApiCourseBuildService).not.toHaveBeenCalled();
  });
});

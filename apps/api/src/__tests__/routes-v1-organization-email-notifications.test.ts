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

vi.mock('@api/services/v1/organization/email-notifications', () => ({
  getPublicApiEmailNotificationsService: vi.fn(),
  updatePublicApiEmailNotificationsService: vi.fn()
}));

vi.mock('@api/services/organization/automation-usage', () => ({
  reserveMcpAutomationUsage: vi.fn(),
  completeMcpAutomationUsage: vi.fn(),
  releaseMcpAutomationUsage: vi.fn()
}));

import {
  getPublicApiEmailNotificationsService,
  updatePublicApiEmailNotificationsService
} from '@api/services/v1/organization/email-notifications';
import {
  completeMcpAutomationUsage,
  releaseMcpAutomationUsage,
  reserveMcpAutomationUsage
} from '@api/services/organization/automation-usage';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { v1Router } from '@api/routes/v1';

const PERSONAL = {
  newStudent: true,
  newSubmission: true,
  gradingResult: true,
  newsfeed: true,
  quizAssigned: true,
  cohortReminder: true,
  session: true,
  courseCompletion: true,
  templateShared: true,
  kbComments: false
};

const PREFERENCES = { personal: PERSONAL, organization: { ...PERSONAL, kbComments: true, enrollmentWelcome: true } };

const app = new Hono().route('/public-api/v1', v1Router);

const requestAs = (type: 'mcp' | 'api', scopes: string[], method: 'GET' | 'PATCH', payload?: unknown) => {
  mocks.authenticate.mockResolvedValue({
    id: `${type}-key`,
    organizationId: 'org-1',
    createdByProfileId: 'actor-1',
    type,
    scopes
  });

  return app.request('/public-api/v1/organization/email-notifications', {
    method,
    body: method === 'GET' ? undefined : JSON.stringify(payload),
    headers: { Authorization: 'Bearer cio_mcp_test', 'content-type': 'application/json' }
  });
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(reserveMcpAutomationUsage).mockResolvedValue('usage-1');
  vi.mocked(completeMcpAutomationUsage).mockResolvedValue(undefined);
  vi.mocked(releaseMcpAutomationUsage).mockResolvedValue(undefined);
  vi.mocked(getPublicApiEmailNotificationsService).mockResolvedValue(PREFERENCES);
  vi.mocked(updatePublicApiEmailNotificationsService).mockResolvedValue(PREFERENCES);
});

describe('GET /public-api/v1/organization/email-notifications', () => {
  it('returns the preferences for the key creator, uncached', async () => {
    const response = await requestAs('api', ['public_api:*'], 'GET');

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ success: true, data: PREFERENCES });
    expect(getPublicApiEmailNotificationsService).toHaveBeenCalledWith('org-1', 'actor-1');
  });
});

describe('PATCH /public-api/v1/organization/email-notifications', () => {
  it.each([
    ['a personal switch', { personal: { kbComments: false } }],
    ['an organization default', { organization: { kbComments: false, enrollmentWelcome: false } }],
    ['both sections', { personal: { newsfeed: false }, organization: { templateShared: false } }]
  ])('updates %s', async (_label, payload) => {
    const response = await requestAs('api', ['public_api:*'], 'PATCH', payload);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: PREFERENCES });
    expect(updatePublicApiEmailNotificationsService).toHaveBeenCalledWith('org-1', 'actor-1', payload);
  });

  it.each([
    ['an empty body', {}],
    ['empty sections', { personal: {}, organization: {} }],
    ['a personal enrollment welcome switch only', { personal: { enrollmentWelcome: false } }],
    ['a switch that is not a boolean', { personal: { kbComments: 'off' } }]
  ])('returns 400 for %s', async (_label, payload) => {
    const response = await requestAs('api', ['public_api:*'], 'PATCH', payload);

    expect(response.status).toBe(400);
    expect(updatePublicApiEmailNotificationsService).not.toHaveBeenCalled();
  });

  it('passes on a 403 when a non-admin sends organization defaults', async () => {
    vi.mocked(updatePublicApiEmailNotificationsService).mockRejectedValue(
      new AppError('Automation actor must be an organization admin', ErrorCodes.ORG_TEAM_NOT_AUTHORIZED, 403)
    );

    const response = await requestAs('api', ['public_api:*'], 'PATCH', { organization: { kbComments: false } });

    expect(response.status).toBe(403);
  });
});

describe('MCP keys on the email notifications route', () => {
  it('meters get_email_notifications at 0 credits with organization:read', async () => {
    const response = await requestAs('mcp', ['organization:read'], 'GET');

    expect(response.status).toBe(200);
    expect(completeMcpAutomationUsage).toHaveBeenCalledWith('usage-1', 'get_email_notifications', 0);
  });

  it('meters update_email_notifications at 1 credit with organization:write', async () => {
    const response = await requestAs('mcp', ['organization:read', 'organization:write'], 'PATCH', {
      personal: { kbComments: false }
    });

    expect(response.status).toBe(200);
    expect(completeMcpAutomationUsage).toHaveBeenCalledWith('usage-1', 'update_email_notifications', 1);
  });

  it('refuses a PATCH from a key with only organization:read before the handler runs', async () => {
    const response = await requestAs('mcp', ['organization:read'], 'PATCH', { personal: { kbComments: false } });

    expect(response.status).toBe(403);
    expect(updatePublicApiEmailNotificationsService).not.toHaveBeenCalled();
  });
});

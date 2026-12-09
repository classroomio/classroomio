import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';
import { Hono } from '@api/utils/hono';

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  complete: vi.fn(),
  getInviteLink: vi.fn(),
  createInviteLink: vi.fn(),
  setInviteLinkRevoked: vi.fn()
}));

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

vi.mock('@api/services/organization/automation-usage', () => ({
  reserveMcpAutomationUsage: vi.fn().mockResolvedValue('reservation-id'),
  completeMcpAutomationUsage: mocks.complete,
  releaseMcpAutomationUsage: vi.fn()
}));

vi.mock('@api/services/v1/learning-paths', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@api/services/v1/learning-paths')>();

  return {
    ...actual,
    getPublicApiLearningPathInviteLinkService: mocks.getInviteLink,
    createPublicApiLearningPathInviteLinkService: mocks.createInviteLink,
    setPublicApiLearningPathInviteLinkRevokedService: mocks.setInviteLinkRevoked
  };
});

import { v1Router } from '@api/routes/v1';

const PATH_ID = '11111111-1111-4111-8111-111111111111';
const LINK = { id: PATH_ID, token: 'tok', inviteLink: 'https://app.test/invite/r/tok', isRevoked: false };

const app = new Hono().route('/public-api/v1', v1Router);

function request(method: string, body?: unknown) {
  return app.request(`/public-api/v1/learning-paths/${PATH_ID}/invite-link`, {
    method,
    headers: { Authorization: 'Bearer cio_mcp_test', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

function useKeyScopes(scopes: string[]) {
  mocks.authenticate.mockResolvedValue({
    id: 'key-id',
    organizationId: 'org-id',
    createdByProfileId: 'actor-id',
    type: 'mcp',
    scopes
  });
}

describe('MCP key through the real v1 learning path invite-link routes (scopes and metering)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.complete.mockResolvedValue(undefined);
    mocks.getInviteLink.mockResolvedValue(null);
    mocks.createInviteLink.mockResolvedValue(LINK);
    mocks.setInviteLinkRevoked.mockResolvedValue({ ...LINK, isRevoked: true });
    useKeyScopes(['learning_path:read', 'learning_path:write']);
  });

  it.each([
    ['GET', undefined, 'get_learning_path_invite_link'],
    ['POST', undefined, 'create_learning_path_invite_link'],
    ['PATCH', { isRevoked: true }, 'set_learning_path_invite_link_revoked']
  ])('%s is metered as %s and acts as the key creator in the key org', async (method, body, toolName) => {
    const response = await request(method, body);

    expect(response.status).toBe(200);
    expect(mocks.complete).toHaveBeenCalledWith('reservation-id', toolName, expect.any(Number));
  });

  it('passes the key org and creator to the service', async () => {
    await request('POST');

    expect(mocks.createInviteLink).toHaveBeenCalledWith('org-id', 'actor-id', { pathId: PATH_ID });
  });

  it.each([
    ['POST', undefined],
    ['PATCH', { isRevoked: true }]
  ])('a read-only key cannot %s the link', async (method, body) => {
    useKeyScopes(['learning_path:read']);

    const response = await request(method, body);

    expect(response.status).toBe(403);
    expect(mocks.createInviteLink).not.toHaveBeenCalled();
    expect(mocks.setInviteLinkRevoked).not.toHaveBeenCalled();
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it('a key without learning path scopes cannot read the link', async () => {
    useKeyScopes(['cohort:read']);

    const response = await request('GET');

    expect(response.status).toBe(403);
    expect(mocks.getInviteLink).not.toHaveBeenCalled();
  });
});

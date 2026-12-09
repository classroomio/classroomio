import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  automationKey: null as null | { type: string },
  updateLearningPathService: vi.fn(),
  assertMcpAutomationUsageAllowed: vi.fn(),
  recordMcpAutomationUsage: vi.fn(),
  fetchInviteLinkForResource: vi.fn(),
  getOrCreateInviteLinkForResource: vi.fn(),
  toggleInviteLinkForResource: vi.fn(),
  passThrough: async (_c: unknown, next: () => Promise<void>) => next()
}));

vi.mock('@api/middlewares/auth-or-automation-key', () => ({
  authOrAutomationKeyMiddleware: async (
    c: { set: (key: string, value: unknown) => void },
    next: () => Promise<void>
  ) => {
    c.set('actorId', 'actor-1');
    c.set('orgId', 'org-1');
    if (mocks.automationKey) c.set('automationKey', mocks.automationKey);
    await next();
  }
}));
vi.mock('@api/middlewares/learning-path-team-or-automation-key', () => ({
  learningPathTeamOrAutomationKeyMiddleware:
    () => async (c: { set: (key: string, value: unknown) => void }, next: () => Promise<void>) => {
      c.set('learningPath', { id: '22222222-2222-4222-8222-222222222222', organizationId: 'org-1' });
      await next();
    }
}));
vi.mock('@api/middlewares/auth', () => ({ authMiddleware: mocks.passThrough }));
vi.mock('@api/middlewares/learning-path-member', () => ({ learningPathMemberMiddleware: mocks.passThrough }));
vi.mock('@api/middlewares/learning-path-team', () => ({ learningPathTeamMiddleware: mocks.passThrough }));
vi.mock('@api/middlewares/rate-limiter', () => ({ createRateLimiter: () => mocks.passThrough }));
vi.mock('@api/services/organization/automation-usage', () => ({
  assertMcpAutomationUsageAllowed: mocks.assertMcpAutomationUsageAllowed,
  recordMcpAutomationUsage: mocks.recordMcpAutomationUsage
}));
vi.mock('@api/services/learning-path', () => ({ updateLearningPathService: mocks.updateLearningPathService }));
vi.mock('@api/services/invite-link', () => ({
  fetchInviteLinkForResource: mocks.fetchInviteLinkForResource,
  getOrCreateInviteLinkForResource: mocks.getOrCreateInviteLinkForResource,
  toggleInviteLinkForResource: mocks.toggleInviteLinkForResource
}));
vi.mock('@api/utils/certificate', () => ({}));

import { Hono } from '@api/utils/hono';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { learningPathRouter } from './learning-path';

const PATH_ID = '22222222-2222-4222-8222-222222222222';
const LANDING_PAGE = { title: 'Learn it all' };

function put(body: unknown) {
  return new Hono().route('/', learningPathRouter).request(`/${PATH_ID}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
}

describe('PUT /learning-path/:pathId', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.automationKey = null;
    mocks.updateLearningPathService.mockResolvedValue({ id: PATH_ID });
  });

  it('an automation key sending a non-landing-page field gets 400 and nothing is written', async () => {
    mocks.automationKey = { type: 'mcp' };

    const response = await put({ landingPage: LANDING_PAGE, cost: 100 });
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toMatchObject({ success: false, field: 'cost' });
    expect(mocks.updateLearningPathService).not.toHaveBeenCalled();
  });

  it('an automation key cannot inject certificate or welcome email settings', async () => {
    mocks.automationKey = { type: 'mcp' };

    const response = await put({
      landingPage: LANDING_PAGE,
      certificate: { emailMessage: '<p>x</p>' },
      welcomeEmailMessage: '<p>hi</p>'
    });

    expect(response.status).toBe(400);
    expect(mocks.updateLearningPathService).not.toHaveBeenCalled();
  });

  it('an automation key sending only landingPage updates and is metered', async () => {
    mocks.automationKey = { type: 'mcp' };

    const response = await put({ landingPage: LANDING_PAGE });

    expect(response.status).toBe(200);
    expect(mocks.updateLearningPathService).toHaveBeenCalledWith(
      PATH_ID,
      'actor-1',
      { landingPage: expect.objectContaining(LANDING_PAGE) },
      undefined
    );
    expect(mocks.recordMcpAutomationUsage).toHaveBeenCalledWith(
      mocks.automationKey,
      'update_learning_path_landing_page',
      { pathId: PATH_ID }
    );
  });

  it('a session user can still update other fields', async () => {
    const response = await put({ name: 'Renamed', cost: 100 });

    expect(response.status).toBe(200);
    expect(mocks.updateLearningPathService).toHaveBeenCalledWith(
      PATH_ID,
      'actor-1',
      expect.objectContaining({ name: 'Renamed', cost: 100 }),
      undefined
    );
  });
});

describe('/learning-path/:pathId/invite-link', () => {
  const LINK = { id: 'link-1', token: 'tok', inviteLink: 'https://app.test/invite/r/tok', isRevoked: false };

  function request(method: string, body?: unknown) {
    return new Hono().route('/', learningPathRouter).request(`/${PATH_ID}/invite-link`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.automationKey = null;
    mocks.fetchInviteLinkForResource.mockResolvedValue(LINK);
    mocks.getOrCreateInviteLinkForResource.mockResolvedValue(LINK);
    mocks.toggleInviteLinkForResource.mockResolvedValue({ ...LINK, isRevoked: true });
  });

  it('a session user gets, creates and toggles the link without metering', async () => {
    expect((await request('GET')).status).toBe(200);
    expect((await request('POST')).status).toBe(200);
    expect((await request('PATCH', { isRevoked: true })).status).toBe(200);

    expect(mocks.fetchInviteLinkForResource).toHaveBeenCalledWith('LEARNING_PATH', PATH_ID);
    expect(mocks.getOrCreateInviteLinkForResource).toHaveBeenCalledWith('LEARNING_PATH', PATH_ID, 'actor-1');
    expect(mocks.toggleInviteLinkForResource).toHaveBeenCalledWith('LEARNING_PATH', PATH_ID, true, 'actor-1');
    expect(mocks.assertMcpAutomationUsageAllowed).not.toHaveBeenCalled();
    expect(mocks.recordMcpAutomationUsage).not.toHaveBeenCalled();
  });

  it.each([
    ['GET', undefined, 'get_learning_path_invite_link', { pathId: PATH_ID }],
    ['POST', undefined, 'create_learning_path_invite_link', { pathId: PATH_ID }],
    ['PATCH', { isRevoked: false }, 'set_learning_path_invite_link_revoked', { pathId: PATH_ID, isRevoked: false }]
  ])('an MCP key calling %s is checked and metered as %s', async (method, body, toolName, metadata) => {
    mocks.automationKey = { type: 'mcp' };

    const response = await request(method, body);

    expect(response.status).toBe(200);
    expect(mocks.assertMcpAutomationUsageAllowed).toHaveBeenCalledWith(mocks.automationKey, toolName);
    expect(mocks.recordMcpAutomationUsage).toHaveBeenCalledWith(mocks.automationKey, toolName, metadata);
  });

  it('an MCP key over its limit changes nothing and is not metered', async () => {
    mocks.automationKey = { type: 'mcp' };
    mocks.assertMcpAutomationUsageAllowed.mockRejectedValue(
      new AppError('Automation rate limit exceeded', ErrorCodes.AUTOMATION_RATE_LIMIT_EXCEEDED, 429)
    );

    const response = await request('POST');

    expect(response.status).toBe(429);
    expect(mocks.getOrCreateInviteLinkForResource).not.toHaveBeenCalled();
    expect(mocks.recordMcpAutomationUsage).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  isKbAskAiEnabled: vi.fn(),
  ipLimiter: vi.fn(),
  siteLimiter: vi.fn(),
  askKbSiteService: vi.fn()
}));

vi.mock('@api/utils/kb-ask-ai', () => ({ isKbAskAiEnabled: mocks.isKbAskAiEnabled }));

vi.mock('@api/middlewares/rate-limiter', () => ({
  kbPageFeedbackRateLimiter: vi.fn(async (_c: unknown, next: () => Promise<void>) => next()),
  kbSiteAskIpRateLimiter: vi.fn(async (_c: unknown, next: () => Promise<void>) => {
    mocks.ipLimiter();
    await next();
  }),
  kbSiteAskSiteRateLimiter: vi.fn(async (_c: unknown, next: () => Promise<void>) => {
    mocks.siteLimiter();
    await next();
  })
}));

vi.mock('@api/services/kb/ask', () => ({ askKbSiteService: mocks.askKbSiteService }));
vi.mock('@api/services/kb/public-kb-page', () => ({
  getPublicKbPageService: vi.fn(),
  recordPublicKbPageFeedbackService: vi.fn()
}));
vi.mock('@api/services/kb/site', () => ({
  getPublicKbSiteService: vi.fn(),
  searchPublicKbSiteService: vi.fn()
}));

import { Hono } from '@api/utils/hono';
import { publicKbPageRouter } from '@api/routes/org-site/public-kb-page';

function appFor(user: { id: string } | null) {
  return new Hono()
    .use('*', async (c, next) => {
      c.set('user', user as never);
      c.set('orgRoles', user ? { 'org-1': 3 } : {});
      await next();
    })
    .route('/org-site/kb', publicKbPageRouter);
}

function ask(app: ReturnType<typeof appFor>) {
  return app.request('/org-site/kb/ask?siteName=acme', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ question: 'how do refunds work?' })
  });
}

describe('POST /org-site/kb/ask with KB_ASK_AI_ENABLED off', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isKbAskAiEnabled.mockReturnValue(false);
    mocks.askKbSiteService.mockResolvedValue({ answered: true });
  });

  it('refuses a visitor who is not signed in before rate limiting or the service', async () => {
    const response = await ask(appFor(null));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ success: false, code: 'KB_ASK_AI_UNAVAILABLE' });
    expect(mocks.ipLimiter).not.toHaveBeenCalled();
    expect(mocks.siteLimiter).not.toHaveBeenCalled();
    expect(mocks.askKbSiteService).not.toHaveBeenCalled();
  });

  it('lets a signed-in user through to the service, which checks membership', async () => {
    const response = await ask(appFor({ id: 'user-1' }));

    expect(response.status).toBe(200);
    expect(mocks.askKbSiteService).toHaveBeenCalledOnce();
  });
});

describe('POST /org-site/kb/ask with KB_ASK_AI_ENABLED on', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isKbAskAiEnabled.mockReturnValue(true);
    mocks.askKbSiteService.mockResolvedValue({ answered: true });
  });

  it('answers a visitor who is not signed in', async () => {
    const response = await ask(appFor(null));

    expect(response.status).toBe(200);
    expect(mocks.askKbSiteService).toHaveBeenCalledOnce();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';
import { ROLE } from '@cio/utils/constants';

const mocks = vi.hoisted(() => ({
  isKbAiEnabled: vi.fn(),
  rateLimiter: vi.fn(),
  askKbService: vi.fn(),
  askKbSiteService: vi.fn(),
  createAiKbPageCommentReviewService: vi.fn()
}));

vi.mock('@api/utils/kb-ai', () => ({ isKbAiEnabled: mocks.isKbAiEnabled }));

vi.mock('@api/middlewares/auth', () => ({
  authMiddleware: async (context: Context, next: Next) => {
    context.set('user', { id: 'profile-1' } as never);
    context.set('orgRoles', { 'org-1': ROLE.ADMIN });
    await next();
  }
}));

vi.mock('@api/middlewares/rate-limiter', async (importOriginal) => {
  const original = await importOriginal<typeof import('@api/middlewares/rate-limiter')>();
  const countedLimiter = async (_c: Context, next: Next) => {
    mocks.rateLimiter();
    await next();
  };

  return {
    ...original,
    createRateLimiter: () => countedLimiter,
    kbPageFeedbackRateLimiter: countedLimiter,
    kbSiteAskIpRateLimiter: countedLimiter,
    kbSiteAskSiteRateLimiter: countedLimiter
  };
});

vi.mock('@api/services/kb/ask', () => ({
  askKbService: mocks.askKbService,
  askKbSiteService: mocks.askKbSiteService
}));
vi.mock('@api/services/kb/ai-comments', () => ({
  createAiKbPageCommentReviewService: mocks.createAiKbPageCommentReviewService
}));
vi.mock('@api/services/kb/public-kb-page', () => ({
  getPublicKbPageService: vi.fn(),
  recordPublicKbPageFeedbackService: vi.fn()
}));
vi.mock('@api/services/kb/site', () => ({
  getPublicKbSiteService: vi.fn(),
  searchPublicKbSiteService: vi.fn()
}));

import { Hono } from '@api/utils/hono';
import { kbRouter } from '@api/routes/kb/kb';
import { publicKbPageRouter } from '@api/routes/org-site/public-kb-page';

const KB_PAGE_ID = '33333333-3333-4333-8333-333333333333';

function siteAppFor(user: { id: string } | null) {
  return new Hono()
    .use('*', async (c, next) => {
      c.set('user', user as never);
      c.set('orgRoles', user ? { 'org-1': ROLE.STUDENT } : {});
      await next();
    })
    .route('/org-site/kb', publicKbPageRouter);
}

async function postJson(
  app: { request: (path: string, init: RequestInit) => Response | Promise<Response> },
  path: string,
  body: unknown
) {
  return app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cio-org-id': 'org-1' },
    body: JSON.stringify(body)
  });
}

const gatedRequests: [string, () => Promise<Response>, () => unknown][] = [
  [
    'POST /org-site/kb/ask from a visitor',
    () => postJson(siteAppFor(null), '/org-site/kb/ask?siteName=acme', { question: 'how do refunds work?' }),
    () => mocks.askKbSiteService
  ],
  [
    'POST /org-site/kb/ask from a signed-in member',
    () =>
      postJson(siteAppFor({ id: 'profile-1' }), '/org-site/kb/ask?siteName=acme', { question: 'how do refunds work?' }),
    () => mocks.askKbSiteService
  ],
  [
    'POST /kb/ask from an admin',
    () => postJson(kbRouter, '/ask', { question: 'how do refunds work?' }),
    () => mocks.askKbService
  ],
  [
    'POST /kb/:kbPageId/comment-threads/ai-review from an admin',
    () => postJson(kbRouter, `/${KB_PAGE_ID}/comment-threads/ai-review`, {}),
    () => mocks.createAiKbPageCommentReviewService
  ]
];

describe('Knowledge Base AI routes with KB_AI_ENABLED off', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isKbAiEnabled.mockReturnValue(false);
  });

  it.each(gatedRequests)(
    'refuses %s with KB_AI_DISABLED before rate limiting or the service',
    async (_label, send, service) => {
      const response = await send();

      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ success: false, code: 'KB_AI_DISABLED' });
      expect(mocks.rateLimiter).not.toHaveBeenCalled();
      expect(service()).not.toHaveBeenCalled();
    }
  );

  it('tells the dashboard Knowledge Base AI is off', async () => {
    const response = await kbRouter.request('/ask', { headers: { 'cio-org-id': 'org-1' } });

    expect(await response.json()).toEqual({ success: true, data: { enabled: false } });
  });
});

describe('Knowledge Base AI routes with KB_AI_ENABLED on', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isKbAiEnabled.mockReturnValue(true);
    mocks.askKbService.mockResolvedValue({ answered: true });
    mocks.askKbSiteService.mockResolvedValue({ answered: true });
    mocks.createAiKbPageCommentReviewService.mockResolvedValue({ createdCount: 0, threads: [] });
  });

  it.each(gatedRequests)('lets %s through to the service', async (_label, send, service) => {
    const response = await send();

    expect(response.status).toBeLessThan(300);
    expect(service()).toHaveBeenCalledOnce();
  });

  it('tells the dashboard Knowledge Base AI is on', async () => {
    const response = await kbRouter.request('/ask', { headers: { 'cio-org-id': 'org-1' } });

    expect(await response.json()).toEqual({ success: true, data: { enabled: true } });
  });
});

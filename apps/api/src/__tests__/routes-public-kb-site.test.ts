import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';

vi.mock('@api/middlewares/rate-limiter', () => ({
  kbPageFeedbackRateLimiter: async (_c: Context, next: Next) => next(),
  kbSiteAskIpRateLimiter: async (_c: Context, next: Next) => next(),
  kbSiteAskSiteRateLimiter: async (_c: Context, next: Next) => next()
}));

vi.mock('@api/services/kb/public-kb-page', () => ({
  getPublicKbPageService: vi.fn(),
  recordPublicKbPageFeedbackService: vi.fn()
}));

vi.mock('@api/services/kb/site', () => ({
  getPublicKbSiteService: vi.fn(),
  searchPublicKbSiteService: vi.fn()
}));

import { recordPublicKbPageFeedbackService } from '@api/services/kb/public-kb-page';
import { publicKbPageRouter } from '@api/routes/org-site/public-kb-page';

const VISITOR_KEY = '6f1c2a5e-8b1d-4c3e-9a7f-2d4b6c8e0a1f';

function postFeedback(body: unknown, slug = 'refund-policy') {
  return publicKbPageRouter.request(`/${slug}/feedback?siteName=acme`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

describe('POST /org-site/kb/:kbPageSlug/feedback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('records an answer for a page on the help site', async () => {
    vi.mocked(recordPublicKbPageFeedbackService).mockResolvedValue(true);

    const response = await postFeedback({ visitorKey: VISITOR_KEY, helpful: false });

    expect(response.status).toBe(200);
    expect(recordPublicKbPageFeedbackService).toHaveBeenCalledWith(
      'acme',
      'refund-policy',
      VISITOR_KEY,
      false,
      undefined
    );
  });

  it('returns 404 when the page is not on the help site', async () => {
    vi.mocked(recordPublicKbPageFeedbackService).mockResolvedValue(false);

    const response = await postFeedback({ visitorKey: VISITOR_KEY, helpful: true });

    expect(response.status).toBe(404);
  });

  it('rejects a visitor key that is not a uuid', async () => {
    const response = await postFeedback({ visitorKey: 'anything', helpful: true });

    expect(response.status).toBe(400);
    expect(recordPublicKbPageFeedbackService).not.toHaveBeenCalled();
  });
});

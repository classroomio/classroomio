import {
  ZKbAsk,
  ZPublicKbPageBySlugParam,
  ZPublicKbPageFeedback,
  ZPublicKbPageQuery,
  ZPublicKbSearchQuery
} from '@cio/utils/validation/kb';
import { createRateLimiter, kbPageFeedbackRateLimiter } from '@api/middlewares/rate-limiter';
import { extractClientIp } from '@api/utils/redis/key-generators';
import { askKbSiteService } from '@api/services/kb/ask';
import { getPublicKbPageService, recordPublicKbPageFeedbackService } from '@api/services/kb/public-kb-page';
import { getPublicKbSiteService, searchPublicKbSiteService } from '@api/services/kb/site';
import { Hono } from '@api/utils/hono';
import { handleError } from '@api/utils/errors';
import { zValidator } from '@hono/zod-validator';

const kbSiteAskIpRateLimiter = createRateLimiter({
  maxRequests: 10,
  keyGenerator: (c) => `kb_site_ask_ip:${extractClientIp(c)}`,
  failClosed: true,
  scope: 'route'
});

const kbSiteAskSiteRateLimiter = createRateLimiter({
  maxRequests: 120,
  keyGenerator: (c) => `kb_site_ask_site:${c.req.query('siteName') ?? ''}`,
  failClosed: true,
  scope: 'route'
});

export const publicKbPageRouter = new Hono()
  .post(
    '/ask',
    zValidator('query', ZPublicKbPageQuery),
    kbSiteAskIpRateLimiter,
    kbSiteAskSiteRateLimiter,
    zValidator('json', ZKbAsk),
    async (c) => {
      try {
        const { siteName } = c.req.valid('query');
        const { question } = c.req.valid('json');
        const data = await askKbSiteService(siteName, question, c.get('orgRoles'), c.get('user')?.id ?? null);

        return c.json({ success: true as const, data });
      } catch (error) {
        return handleError(c, error, 'Failed to answer the question');
      }
    }
  )
  .get('/', zValidator('query', ZPublicKbPageQuery), async (c) => {
    try {
      const { siteName } = c.req.valid('query');
      const site = await getPublicKbSiteService(siteName, c.get('orgRoles'));

      if (!site) {
        return c.json(
          {
            success: false as const,
            error: 'Help center not found',
            code: 'ORG_NOT_FOUND'
          },
          404
        );
      }

      return c.json({ success: true as const, data: site });
    } catch (error) {
      return handleError(c, error, 'Failed to load help center');
    }
  })
  .get('/search/pages', zValidator('query', ZPublicKbSearchQuery), async (c) => {
    try {
      const { siteName, q } = c.req.valid('query');
      const results = await searchPublicKbSiteService(siteName, q, c.get('orgRoles'));

      return c.json({ success: true as const, data: results });
    } catch (error) {
      return handleError(c, error, 'Failed to search help center');
    }
  })
  .get(
    '/:kbPageSlug',
    zValidator('param', ZPublicKbPageBySlugParam),
    zValidator('query', ZPublicKbPageQuery),
    async (c) => {
      try {
        const { kbPageSlug } = c.req.valid('param');
        const { siteName } = c.req.valid('query');
        const kbPage = await getPublicKbPageService(siteName, kbPageSlug, c.get('orgRoles'));

        if (!kbPage) {
          return c.json(
            {
              success: false as const,
              error: 'Public page not found',
              code: 'KB_PAGE_NOT_FOUND'
            },
            404
          );
        }

        return c.json({ success: true as const, data: kbPage });
      } catch (error) {
        return handleError(c, error, 'Failed to load public page');
      }
    }
  )
  .post(
    '/:kbPageSlug/feedback',
    kbPageFeedbackRateLimiter,
    zValidator('param', ZPublicKbPageBySlugParam),
    zValidator('query', ZPublicKbPageQuery),
    zValidator('json', ZPublicKbPageFeedback),
    async (c) => {
      try {
        const { kbPageSlug } = c.req.valid('param');
        const { siteName } = c.req.valid('query');
        const { visitorKey, helpful } = c.req.valid('json');
        const recorded = await recordPublicKbPageFeedbackService(
          siteName,
          kbPageSlug,
          visitorKey,
          helpful,
          c.get('orgRoles')
        );

        if (!recorded) {
          return c.json(
            {
              success: false as const,
              error: 'Public page not found',
              code: 'KB_PAGE_NOT_FOUND'
            },
            404
          );
        }

        return c.json({ success: true as const, data: { helpful } });
      } catch (error) {
        return handleError(c, error, 'Failed to record page feedback');
      }
    }
  );

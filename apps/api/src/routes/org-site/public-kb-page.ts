import { ZPublicKbPageBySlugParam, ZPublicKbPageQuery, ZPublicKbSearchQuery } from '@cio/utils/validation/kb';
import { getPublicKbPageService } from '@api/services/kb/public-kb-page';
import { getPublicKbSiteService, searchPublicKbSiteService } from '@api/services/kb/site';
import { Hono } from '@api/utils/hono';
import { handleError } from '@api/utils/errors';
import { zValidator } from '@hono/zod-validator';

export const publicKbPageRouter = new Hono()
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
  );

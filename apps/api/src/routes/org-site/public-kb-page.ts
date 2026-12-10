import { ZPublicKbPageBySlugParam, ZPublicKbPageQuery } from '@cio/utils/validation/kb';
import { getPublicKbPageService } from '@api/services/kb/public-kb-page';
import { Hono } from '@api/utils/hono';
import { handleError } from '@api/utils/errors';
import { zValidator } from '@hono/zod-validator';

export const publicKbPageRouter = new Hono().get(
  '/:kbPageSlug',
  zValidator('param', ZPublicKbPageBySlugParam),
  zValidator('query', ZPublicKbPageQuery),
  async (c) => {
    try {
      const { kbPageSlug } = c.req.valid('param');
      const { siteName } = c.req.valid('query');
      const kbPage = await getPublicKbPageService(siteName, kbPageSlug);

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

import { zValidator } from '@hono/zod-validator';
import {
  ZCreateSitePage,
  ZReplaceSiteBlockItems,
  ZReplaceSitePostBlockItems,
  ZSaveSitePageDraft,
  ZSiteBlockItemsParam,
  ZSitePageParam,
  ZUpdateSitePageSettings
} from '@cio/utils/validation/site';
import { authMiddleware } from '@api/middlewares/auth';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import { replaceSiteBlockItemsService, replaceSiteBlockPostItemsService } from '@api/services/site/block-items';
import { saveSitePageDraft } from '@api/services/site/draft';
import {
  createSitePageService,
  deleteSitePageService,
  getSitePageDetail,
  updateSitePageSettingsService
} from '@api/services/site/pages';
import { handleError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';

export const sitePagesRouter = new Hono()
  .post('/', authMiddleware, orgAdminMiddleware, zValidator('json', ZCreateSitePage), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const input = c.req.valid('json');
      const page = await createSitePageService(orgId, c.get('user')!.id, input);

      return c.json({ success: true as const, data: page }, 201);
    } catch (error) {
      return handleError(c, error, 'Failed to create page');
    }
  })
  .get('/:pageId', authMiddleware, orgAdminMiddleware, zValidator('param', ZSitePageParam), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const { pageId } = c.req.valid('param');
      const page = await getSitePageDetail(orgId, pageId);

      return c.json({ success: true as const, data: page });
    } catch (error) {
      return handleError(c, error, 'Failed to load page');
    }
  })
  .put(
    '/:pageId',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZSitePageParam),
    zValidator('json', ZSaveSitePageDraft),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const { pageId } = c.req.valid('param');
        const input = c.req.valid('json');
        const saved = await saveSitePageDraft(orgId, pageId, c.get('user')!.id, input);

        return c.json({ success: true as const, data: saved });
      } catch (error) {
        return handleError(c, error, 'Failed to save page');
      }
    }
  )
  .put(
    '/:pageId/settings',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZSitePageParam),
    zValidator('json', ZUpdateSitePageSettings),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const { pageId } = c.req.valid('param');
        const patch = c.req.valid('json');
        const page = await updateSitePageSettingsService(orgId, pageId, c.get('user')!.id, patch);

        return c.json({ success: true as const, data: page });
      } catch (error) {
        return handleError(c, error, 'Failed to update page settings');
      }
    }
  )
  .delete('/:pageId', authMiddleware, orgAdminMiddleware, zValidator('param', ZSitePageParam), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const { pageId } = c.req.valid('param');
      const result = await deleteSitePageService(orgId, pageId);

      return c.json({ success: true as const, data: result });
    } catch (error) {
      return handleError(c, error, 'Failed to delete page');
    }
  })
  .put(
    '/:pageId/blocks/:blockId/items',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZSiteBlockItemsParam),
    zValidator('json', ZReplaceSiteBlockItems),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const { pageId, blockId } = c.req.valid('param');
        const { courseIds } = c.req.valid('json');
        const result = await replaceSiteBlockItemsService(orgId, pageId, blockId, courseIds);

        return c.json({ success: true as const, data: result });
      } catch (error) {
        return handleError(c, error, 'Failed to update block items');
      }
    }
  )
  .put(
    '/:pageId/blocks/:blockId/post-items',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZSiteBlockItemsParam),
    zValidator('json', ZReplaceSitePostBlockItems),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const { pageId, blockId } = c.req.valid('param');
        const { postIds } = c.req.valid('json');
        const result = await replaceSiteBlockPostItemsService(orgId, pageId, blockId, postIds);

        return c.json({ success: true as const, data: result });
      } catch (error) {
        return handleError(c, error, 'Failed to update block posts');
      }
    }
  );

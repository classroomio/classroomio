import { zValidator } from '@hono/zod-validator';
import {
  ZCreateSitePost,
  ZListSitePostsQuery,
  ZPublishSitePostInput,
  ZSitePostParam,
  ZUpdateSitePost,
  ZUpdateSitePostsSettings
} from '@cio/utils/validation/site';
import { authMiddleware } from '@api/middlewares/auth';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import { createSitePostPreviewTokenService } from '@api/services/site/preview';
import {
  createSitePostService,
  deleteSitePostService,
  getSitePostService,
  listSitePostsService,
  publishSitePostService,
  unpublishSitePostService,
  updateSitePostService,
  updateSitePostsSettingsService
} from '@api/services/site/posts';
import { handleError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';

export const sitePostsRouter = new Hono()
  .get('/', authMiddleware, orgAdminMiddleware, zValidator('query', ZListSitePostsQuery), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const result = await listSitePostsService(orgId, c.req.valid('query'));

      return c.json({ success: true as const, data: result });
    } catch (error) {
      return handleError(c, error, 'Failed to list posts');
    }
  })
  .post('/', authMiddleware, orgAdminMiddleware, zValidator('json', ZCreateSitePost), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const post = await createSitePostService(orgId, c.get('user')!.id, c.req.valid('json'));

      return c.json({ success: true as const, data: post }, 201);
    } catch (error) {
      return handleError(c, error, 'Failed to create post');
    }
  })
  .put('/settings', authMiddleware, orgAdminMiddleware, zValidator('json', ZUpdateSitePostsSettings), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const result = await updateSitePostsSettingsService(orgId, c.req.valid('json'));

      return c.json({ success: true as const, data: result });
    } catch (error) {
      return handleError(c, error, 'Failed to update posts settings');
    }
  })
  .get('/:postId', authMiddleware, orgAdminMiddleware, zValidator('param', ZSitePostParam), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const post = await getSitePostService(orgId, c.req.valid('param').postId);

      return c.json({ success: true as const, data: post });
    } catch (error) {
      return handleError(c, error, 'Failed to load post');
    }
  })
  .put(
    '/:postId',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZSitePostParam),
    zValidator('json', ZUpdateSitePost),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const post = await updateSitePostService(orgId, c.req.valid('param').postId, c.req.valid('json'));

        return c.json({ success: true as const, data: post });
      } catch (error) {
        return handleError(c, error, 'Failed to update post');
      }
    }
  )
  .post(
    '/:postId/publish',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZSitePostParam),
    zValidator('json', ZPublishSitePostInput),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const post = await publishSitePostService(orgId, c.req.valid('param').postId, c.req.valid('json'));

        return c.json({ success: true as const, data: post });
      } catch (error) {
        return handleError(c, error, 'Failed to publish post');
      }
    }
  )
  .post('/:postId/unpublish', authMiddleware, orgAdminMiddleware, zValidator('param', ZSitePostParam), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const post = await unpublishSitePostService(orgId, c.req.valid('param').postId);

      return c.json({ success: true as const, data: post });
    } catch (error) {
      return handleError(c, error, 'Failed to unpublish post');
    }
  })
  .post(
    '/:postId/preview-token',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZSitePostParam),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const result = await createSitePostPreviewTokenService(orgId, c.req.valid('param').postId);

        return c.json({ success: true as const, data: result });
      } catch (error) {
        return handleError(c, error, 'Failed to create preview link');
      }
    }
  )
  .delete('/:postId', authMiddleware, orgAdminMiddleware, zValidator('param', ZSitePostParam), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const result = await deleteSitePostService(orgId, c.req.valid('param').postId);

      return c.json({ success: true as const, data: result });
    } catch (error) {
      return handleError(c, error, 'Failed to delete post');
    }
  });

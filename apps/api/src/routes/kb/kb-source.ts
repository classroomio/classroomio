import {
  ZKbPageIdParam,
  ZKbSourceIdParam,
  ZKbSourceImport,
  ZKbSourceOAuthComplete,
  ZKbSourceOAuthStart,
  ZKbSourceUpdate
} from '@cio/utils/validation/kb';
import { zValidator } from '@hono/zod-validator';
import { authMiddleware } from '@api/middlewares/auth';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import { orgMemberMiddleware } from '@api/middlewares/org-member';
import {
  completeKbSourceOAuthService,
  detachKbPageService,
  disconnectKbSourceService,
  getKbSourceService,
  importKbSourceService,
  listKbSourcesService,
  refreshKbSourceContainersService,
  startKbSourceOAuthService,
  syncKbSourceNowService,
  updateKbSourceService
} from '@api/services/kb/sources';
import { handleError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';

/**
 * Notion and Confluence connections that import pages into the knowledge base and keep them in sync.
 * Admins manage sources because each one holds a third-party credential; the team may view them.
 */
export const kbSourceRouter = new Hono()
  .get('/', authMiddleware, orgMemberMiddleware, async (c) => {
    try {
      const data = await listKbSourcesService(c.get('orgId')!, c.get('userRole')!);

      return c.json({ success: true as const, data });
    } catch (error) {
      return handleError(c, error, 'Failed to load sources');
    }
  })
  .post(
    '/oauth/start',
    authMiddleware,
    orgMemberMiddleware,
    orgAdminMiddleware,
    zValidator('json', ZKbSourceOAuthStart),
    async (c) => {
      try {
        const { provider } = c.req.valid('json');
        const data = startKbSourceOAuthService(c.get('orgId')!, c.get('user')!.id, provider);

        return c.json({ success: true as const, data });
      } catch (error) {
        return handleError(c, error, 'Failed to start connecting');
      }
    }
  )
  .post(
    '/oauth/complete',
    authMiddleware,
    orgMemberMiddleware,
    orgAdminMiddleware,
    zValidator('json', ZKbSourceOAuthComplete),
    async (c) => {
      try {
        const data = await completeKbSourceOAuthService(c.get('orgId')!, c.get('user')!.id, c.req.valid('json'));

        return c.json({ success: true as const, data });
      } catch (error) {
        return handleError(c, error, 'Failed to connect');
      }
    }
  )
  .post(
    '/pages/:kbPageId/detach',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageIdParam),
    async (c) => {
      try {
        const { kbPageId } = c.req.valid('param');
        const data = await detachKbPageService(c.get('orgId')!, c.get('user')!.id, c.get('userRole')!, kbPageId);

        return c.json({ success: true as const, data });
      } catch (error) {
        return handleError(c, error, 'Failed to detach page');
      }
    }
  )
  .get('/:sourceId', authMiddleware, orgMemberMiddleware, zValidator('param', ZKbSourceIdParam), async (c) => {
    try {
      const data = await getKbSourceService(c.get('orgId')!, c.req.valid('param').sourceId, c.get('userRole')!);

      return c.json({ success: true as const, data });
    } catch (error) {
      return handleError(c, error, 'Failed to load source');
    }
  })
  .put(
    '/:sourceId',
    authMiddleware,
    orgMemberMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZKbSourceIdParam),
    zValidator('json', ZKbSourceUpdate),
    async (c) => {
      try {
        const data = await updateKbSourceService(
          c.get('orgId')!,
          c.get('user')!.id,
          c.req.valid('param').sourceId,
          c.req.valid('json')
        );

        return c.json({ success: true as const, data });
      } catch (error) {
        return handleError(c, error, 'Failed to save sync settings');
      }
    }
  )
  .post(
    '/:sourceId/containers/refresh',
    authMiddleware,
    orgMemberMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZKbSourceIdParam),
    async (c) => {
      try {
        const data = await refreshKbSourceContainersService(c.get('orgId')!, c.req.valid('param').sourceId);

        return c.json({ success: true as const, data });
      } catch (error) {
        return handleError(c, error, 'Failed to refresh spaces');
      }
    }
  )
  .post(
    '/:sourceId/import',
    authMiddleware,
    orgMemberMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZKbSourceIdParam),
    zValidator('json', ZKbSourceImport),
    async (c) => {
      try {
        const data = await importKbSourceService(
          c.get('orgId')!,
          c.get('user')!.id,
          c.req.valid('param').sourceId,
          c.req.valid('json')
        );

        return c.json({ success: true as const, data });
      } catch (error) {
        return handleError(c, error, 'Failed to start import');
      }
    }
  )
  .post(
    '/:sourceId/sync',
    authMiddleware,
    orgMemberMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZKbSourceIdParam),
    async (c) => {
      try {
        const data = await syncKbSourceNowService(c.get('orgId')!, c.get('user')!.id, c.req.valid('param').sourceId);

        return c.json({ success: true as const, data });
      } catch (error) {
        return handleError(c, error, 'Failed to start sync');
      }
    }
  )
  .delete(
    '/:sourceId',
    authMiddleware,
    orgMemberMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZKbSourceIdParam),
    async (c) => {
      try {
        const data = await disconnectKbSourceService(c.get('orgId')!, c.req.valid('param').sourceId);

        return c.json({ success: true as const, data });
      } catch (error) {
        return handleError(c, error, 'Failed to disconnect source');
      }
    }
  );

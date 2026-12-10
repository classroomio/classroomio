import * as z from 'zod';

import {
  ZBlockCreate,
  ZBlockDuplicate,
  ZBlockLocale,
  ZBlockLocaleUpdate,
  ZBlockUpdate,
  ZHtmlPageCreate,
  ZPlacementMove
} from '@cio/utils/validation/block';

import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { orgMemberMiddleware } from '@api/middlewares/org-member';
import {
  createKbPageBlockService,
  createKbPageHtmlPageService,
  duplicateKbPageBlockService,
  listKbPageBlocksService,
  moveKbPagePlacementService,
  removeKbPagePlacementService,
  updateKbPageBlockLocaleService,
  updateKbPageBlockService
} from '@api/services/kb/blocks';
import { handleError } from '@api/utils/errors';
import { zValidator } from '@hono/zod-validator';

const ZKbPageParam = z.object({ kbPageId: z.uuid() });
const ZKbPageBlockParam = z.object({ kbPageId: z.uuid(), blockId: z.uuid() });
const ZKbPageBlockLocaleParam = z.object({ kbPageId: z.uuid(), blockId: z.uuid(), locale: ZBlockLocale });
const ZKbPagePlacementParam = z.object({ kbPageId: z.uuid(), placementId: z.uuid() });

export const kbPageBlockRouter = new Hono()
  .get('/', authMiddleware, orgMemberMiddleware, zValidator('param', ZKbPageParam), async (c) => {
    try {
      const { kbPageId } = c.req.valid('param');
      const actor = {
        organizationId: c.get('orgId')!,
        userId: c.get('user')!.id,
        roleId: c.get('userRole')!,
        kbPageId
      };
      const blocks = await listKbPageBlocksService(actor);

      return c.json({ success: true, data: blocks }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to fetch page blocks');
    }
  })
  .post(
    '/',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageParam),
    zValidator('json', ZBlockCreate),
    async (c) => {
      try {
        const { kbPageId } = c.req.valid('param');
        const actor = {
          organizationId: c.get('orgId')!,
          userId: c.get('user')!.id,
          roleId: c.get('userRole')!,
          kbPageId
        };
        const block = await createKbPageBlockService(actor, c.req.valid('json'));

        return c.json({ success: true, data: block }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to create block');
      }
    }
  )
  .post(
    '/html-pages',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageParam),
    zValidator('json', ZHtmlPageCreate),
    async (c) => {
      try {
        const { kbPageId } = c.req.valid('param');
        const actor = {
          organizationId: c.get('orgId')!,
          userId: c.get('user')!.id,
          roleId: c.get('userRole')!,
          kbPageId
        };
        const page = await createKbPageHtmlPageService(actor, c.req.valid('json'));

        return c.json({ success: true, data: page }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to store HTML page');
      }
    }
  )
  .put(
    '/placements/:placementId/move',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPagePlacementParam),
    zValidator('json', ZPlacementMove),
    async (c) => {
      try {
        const { kbPageId, placementId } = c.req.valid('param');
        const actor = {
          organizationId: c.get('orgId')!,
          userId: c.get('user')!.id,
          roleId: c.get('userRole')!,
          kbPageId
        };
        const block = await moveKbPagePlacementService(actor, placementId, c.req.valid('json'));

        return c.json({ success: true, data: block }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to move block');
      }
    }
  )
  .delete(
    '/placements/:placementId',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPagePlacementParam),
    async (c) => {
      try {
        const { kbPageId, placementId } = c.req.valid('param');
        const actor = {
          organizationId: c.get('orgId')!,
          userId: c.get('user')!.id,
          roleId: c.get('userRole')!,
          kbPageId
        };
        const result = await removeKbPagePlacementService(actor, placementId);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to remove block');
      }
    }
  )
  .patch(
    '/:blockId',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageBlockParam),
    zValidator('json', ZBlockUpdate),
    async (c) => {
      try {
        const { kbPageId, blockId } = c.req.valid('param');
        const actor = {
          organizationId: c.get('orgId')!,
          userId: c.get('user')!.id,
          roleId: c.get('userRole')!,
          kbPageId
        };
        const block = await updateKbPageBlockService(actor, blockId, c.req.valid('json'));

        return c.json({ success: true, data: block }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update block');
      }
    }
  )
  .put(
    '/:blockId/locale/:locale',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageBlockLocaleParam),
    zValidator('json', ZBlockLocaleUpdate),
    async (c) => {
      try {
        const { kbPageId, blockId, locale } = c.req.valid('param');
        const actor = {
          organizationId: c.get('orgId')!,
          userId: c.get('user')!.id,
          roleId: c.get('userRole')!,
          kbPageId
        };
        const block = await updateKbPageBlockLocaleService(actor, blockId, locale, c.req.valid('json'));

        return c.json({ success: true, data: block }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to update block content');
      }
    }
  )
  .post(
    '/:blockId/duplicate',
    authMiddleware,
    orgMemberMiddleware,
    zValidator('param', ZKbPageBlockParam),
    zValidator('json', ZBlockDuplicate),
    async (c) => {
      try {
        const { kbPageId, blockId } = c.req.valid('param');
        const actor = {
          organizationId: c.get('orgId')!,
          userId: c.get('user')!.id,
          roleId: c.get('userRole')!,
          kbPageId
        };
        const block = await duplicateKbPageBlockService(actor, blockId, c.req.valid('json'));

        return c.json({ success: true, data: block }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to duplicate block');
      }
    }
  );

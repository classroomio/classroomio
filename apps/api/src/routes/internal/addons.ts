import { Hono } from '@api/utils/hono';
import { zValidator } from '@hono/zod-validator';
import { apiKeyMiddleware } from '@api/middlewares/api-key';
import { handleError } from '@api/utils/errors';
import { syncOrganizationAddon } from '@api/services/organization/addon';
import { ZSyncOrgAddon } from '@cio/utils/validation/organization';

export const internalAddonsRouter = new Hono().post(
  '/sync',
  apiKeyMiddleware,
  zValidator('json', ZSyncOrgAddon),
  async (c) => {
    try {
      const data = await syncOrganizationAddon(c.req.valid('json'));

      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to sync add-on');
    }
  }
);

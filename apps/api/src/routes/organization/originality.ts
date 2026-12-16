import { ZIntegrityOrgSettingsUpdate } from '@cio/utils/validation/integrity';
import { getOrgOriginalitySettings, updateOrgOriginalitySettings } from '@api/services/integrity';

import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { handleError } from '@api/utils/errors';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import { zValidator } from '@hono/zod-validator';

export const organizationOriginalityRouter = new Hono()
  /**
   * GET /organization/originality
   * Originality settings and plan entitlement of the current organization. Readable on every plan.
   */
  .get('/', authMiddleware, orgAdminMiddleware, async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const data = await getOrgOriginalitySettings(orgId);

      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to load originality settings');
    }
  })
  /**
   * PUT /organization/originality
   * Updates Originality settings. Requires the Enterprise plan.
   */
  .put('/', authMiddleware, orgAdminMiddleware, zValidator('json', ZIntegrityOrgSettingsUpdate), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const data = await updateOrgOriginalitySettings(orgId, c.req.valid('json'), c.get('user')!.id);

      return c.json({ success: true, data }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to save originality settings');
    }
  });

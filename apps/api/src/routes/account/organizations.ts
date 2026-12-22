import {
  createOrganizationForAccount,
  deleteOrganizationFromAccount,
  getAccountUsage,
  getAccountOrganizationLimits,
  listAccountOrganizations
} from '@api/services/account';

import { Hono } from '@api/utils/hono';
import { ZCreateAccountOrganization, ZOrganizationIdParam } from '@cio/utils/validation/account';
import { authMiddleware } from '@api/middlewares/auth';
import { handleError } from '@api/utils/errors';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import { zValidator } from '@hono/zod-validator';

export const accountOrganizationsRouter = new Hono()
  .get('/organizations', authMiddleware, orgAdminMiddleware, async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const [organizations, limits] = await Promise.all([
        listAccountOrganizations(orgId),
        getAccountOrganizationLimits(orgId)
      ]);

      return c.json({ success: true, data: { organizations, limits } }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to fetch account organizations');
    }
  })
  .post(
    '/organizations',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('json', ZCreateAccountOrganization),
    async (c) => {
      try {
        const user = c.get('user')!;
        const orgId = c.req.header('cio-org-id')!;
        const data = c.req.valid('json');

        const organization = await createOrganizationForAccount(orgId, user.id, data);

        return c.json({ success: true, data: organization }, 201);
      } catch (error) {
        return handleError(c, error, 'Failed to create organization');
      }
    }
  )
  .delete(
    '/organizations/:organizationId',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZOrganizationIdParam),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const { organizationId } = c.req.valid('param');

        await deleteOrganizationFromAccount(orgId, organizationId);

        return c.json({ success: true, data: { id: organizationId } }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to delete organization');
      }
    }
  )
  .get('/usage', authMiddleware, orgAdminMiddleware, async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const usage = await getAccountUsage(orgId);

      return c.json({ success: true, data: usage }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to fetch account usage');
    }
  });

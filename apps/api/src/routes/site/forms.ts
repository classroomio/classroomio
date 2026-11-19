import { zValidator } from '@hono/zod-validator';
import { ZExportSiteFormSubmissionsQuery, ZListSiteFormSubmissionsQuery } from '@cio/utils/validation/site';
import { authMiddleware } from '@api/middlewares/auth';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import { exportSiteFormSubmissionsCsv, listSiteFormSubmissionsService } from '@api/services/site/forms';
import { handleError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';

export const siteFormsRouter = new Hono()
  .get(
    '/submissions',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('query', ZListSiteFormSubmissionsQuery),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const query = c.req.valid('query');
        const result = await listSiteFormSubmissionsService(orgId, query);

        return c.json({ success: true as const, data: result });
      } catch (error) {
        return handleError(c, error, 'Failed to list form submissions');
      }
    }
  )
  .get(
    '/submissions/export',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('query', ZExportSiteFormSubmissionsQuery),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const filters = c.req.valid('query');
        const csv = await exportSiteFormSubmissionsCsv(orgId, filters);

        c.header('Content-Type', 'text/csv; charset=utf-8');
        c.header('Content-Disposition', 'attachment; filename="form-submissions.csv"');

        return c.body(csv);
      } catch (error) {
        return handleError(c, error, 'Failed to export form submissions');
      }
    }
  );

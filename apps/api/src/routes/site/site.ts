import { zValidator } from '@hono/zod-validator';
import {
  ZApplySiteTemplate,
  ZCreateSitePreviewToken,
  ZEnableSiteBuilder,
  ZListSiteRevisionsQuery,
  ZPublishSite,
  ZReplaceSiteRedirects,
  ZRestoreSiteRevision,
  ZSiteChrome,
  ZSiteRevisionParam,
  ZSiteTheme
} from '@cio/utils/validation/site';
import { authMiddleware } from '@api/middlewares/auth';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import { enableSiteBuilderService } from '@api/services/site/enablement';
import { runSitePublishChecks } from '@api/services/site/checks';
import { createSitePreviewTokenService } from '@api/services/site/preview';
import { listSiteRevisionsService, publishSiteService, restoreSiteRevisionService } from '@api/services/site/publish';
import { listSiteRedirectsService, replaceSiteRedirectsService } from '@api/services/site/redirects';
import { getSiteOverview, updateSiteChromeService, updateSiteThemeService } from '@api/services/site/site';
import { applySiteTemplateService } from '@api/services/site/templates';
import { handleError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';

export const siteSettingsRouter = new Hono()
  .get('/', authMiddleware, orgAdminMiddleware, async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const overview = await getSiteOverview(orgId);

      return c.json({ success: true as const, data: overview });
    } catch (error) {
      return handleError(c, error, 'Failed to load site');
    }
  })
  .post('/enable', authMiddleware, orgAdminMiddleware, zValidator('json', ZEnableSiteBuilder), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const input = c.req.valid('json');
      const result = await enableSiteBuilderService(orgId, input);

      return c.json({ success: true as const, data: result });
    } catch (error) {
      return handleError(c, error, 'Failed to enable Site Builder');
    }
  })
  .put('/theme', authMiddleware, orgAdminMiddleware, zValidator('json', ZSiteTheme), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const theme = c.req.valid('json');
      const result = await updateSiteThemeService(orgId, theme);

      return c.json({ success: true as const, data: result });
    } catch (error) {
      return handleError(c, error, 'Failed to update site theme');
    }
  })
  .post('/templates/apply', authMiddleware, orgAdminMiddleware, zValidator('json', ZApplySiteTemplate), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const input = c.req.valid('json');
      const result = await applySiteTemplateService(orgId, c.get('user')!.id, input);

      return c.json({ success: true as const, data: result });
    } catch (error) {
      return handleError(c, error, 'Failed to apply template');
    }
  })
  .put('/chrome', authMiddleware, orgAdminMiddleware, zValidator('json', ZSiteChrome), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const chrome = c.req.valid('json');
      const result = await updateSiteChromeService(orgId, chrome);

      return c.json({ success: true as const, data: result });
    } catch (error) {
      return handleError(c, error, 'Failed to update site chrome');
    }
  })
  .get('/checks', authMiddleware, orgAdminMiddleware, async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const checks = await runSitePublishChecks(orgId);

      return c.json({ success: true as const, data: checks });
    } catch (error) {
      return handleError(c, error, 'Failed to run publish checks');
    }
  })
  .post('/publish', authMiddleware, orgAdminMiddleware, zValidator('json', ZPublishSite), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const input = c.req.valid('json');
      const result = await publishSiteService(orgId, c.get('user')!.id, input);

      return c.json({ success: true as const, data: result });
    } catch (error) {
      return handleError(c, error, 'Failed to publish site');
    }
  })
  .get('/revisions', authMiddleware, orgAdminMiddleware, zValidator('query', ZListSiteRevisionsQuery), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const query = c.req.valid('query');
      const result = await listSiteRevisionsService(orgId, query);

      return c.json({ success: true as const, data: result });
    } catch (error) {
      return handleError(c, error, 'Failed to list site revisions');
    }
  })
  .post(
    '/revisions/:revisionId/restore',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('param', ZSiteRevisionParam),
    zValidator('json', ZRestoreSiteRevision),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const { revisionId } = c.req.valid('param');
        const input = c.req.valid('json');
        const result = await restoreSiteRevisionService(orgId, c.get('user')!.id, revisionId, input);

        return c.json({ success: true as const, data: result });
      } catch (error) {
        return handleError(c, error, 'Failed to restore site revision');
      }
    }
  )
  .get('/redirects', authMiddleware, orgAdminMiddleware, async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const result = await listSiteRedirectsService(orgId);

      return c.json({ success: true as const, data: result });
    } catch (error) {
      return handleError(c, error, 'Failed to list redirects');
    }
  })
  .put('/redirects', authMiddleware, orgAdminMiddleware, zValidator('json', ZReplaceSiteRedirects), async (c) => {
    try {
      const orgId = c.req.header('cio-org-id')!;
      const { redirects } = c.req.valid('json');
      const result = await replaceSiteRedirectsService(orgId, redirects);

      return c.json({ success: true as const, data: result });
    } catch (error) {
      return handleError(c, error, 'Failed to update redirects');
    }
  })
  .post(
    '/preview-token',
    authMiddleware,
    orgAdminMiddleware,
    zValidator('json', ZCreateSitePreviewToken),
    async (c) => {
      try {
        const orgId = c.req.header('cio-org-id')!;
        const { pageId } = c.req.valid('json');
        const result = await createSitePreviewTokenService(orgId, pageId);

        return c.json({ success: true as const, data: result });
      } catch (error) {
        return handleError(c, error, 'Failed to create preview link');
      }
    }
  );

import { zValidator } from '@hono/zod-validator';
import {
  ZPublicApiAddMigrationStudents,
  ZPublicApiCreateMigration,
  ZPublicApiCreateMigrationUpload,
  ZPublicApiLaunchMigration,
  ZPublicApiMigrationParam,
  ZPublicApiMigrationMappingsQuery,
  ZPublicApiMigrationsQuery
} from '@cio/utils/validation/public-api';
import { Context, Next } from 'hono';

import { assertPublicApiAllowed } from '@api/services/organization/automation-usage';
import {
  addMigrationStudentsService,
  cancelMigrationService,
  createMigrationService,
  createMigrationUploadService,
  getMigrationService,
  launchMigrationService,
  listMigrationMappingsService,
  listMigrationsService,
  startMigrationService
} from '@api/services/v1/migrations';
import { authMiddleware } from '@api/middlewares/auth';
import { orgAdminMiddleware } from '@api/middlewares/org-admin';
import { createRateLimiter } from '@api/middlewares/rate-limiter';
import { handleError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';

const isStatusRead = (c: Context) => c.req.method === 'GET';

const migrationRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: (c) => (isStatusRead(c) ? 120 : 30),
  message: 'Too many migration requests. Please try again shortly.',
  keyGenerator: (c) =>
    `migration:${isStatusRead(c) ? 'read' : 'write'}:${c.req.header('cio-org-id') ?? 'unknown'}:${c.get('user')?.id ?? 'unknown'}`,
  failClosed: true
});

const migrationPlanMiddleware = async (c: Context, next: Next) => {
  try {
    await assertPublicApiAllowed(c.req.header('cio-org-id')!);
    await next();
  } catch (error) {
    return handleError(c, error, 'Failed to authorize migration access');
  }
};

export const organizationMigrationsRouter = new Hono()
  .use('*', authMiddleware)
  .use('*', orgAdminMiddleware)
  .use('*', migrationRateLimit)
  .use('*', migrationPlanMiddleware)
  .post('/uploads', zValidator('json', ZPublicApiCreateMigrationUpload), async (c) => {
    try {
      const upload = await createMigrationUploadService(
        c.req.header('cio-org-id')!,
        c.get('user')!.id,
        c.req.valid('json')
      );

      return c.json({ success: true, data: upload }, 201);
    } catch (error) {
      return handleError(c, error, 'Failed to create migration upload');
    }
  })
  .post('/', zValidator('json', ZPublicApiCreateMigration), async (c) => {
    try {
      const result = await createMigrationService(
        c.req.header('cio-org-id')!,
        c.get('user')!.id,
        'dashboard',
        c.req.valid('json'),
        c.req.header('Idempotency-Key')
      );
      if (result.dryRun) return c.json({ success: true, data: result.plan }, 200);

      return c.json({ success: true, data: result.migration }, 202);
    } catch (error) {
      return handleError(c, error, 'Failed to create migration');
    }
  })
  .get('/', zValidator('query', ZPublicApiMigrationsQuery), async (c) => {
    try {
      const result = await listMigrationsService(c.req.header('cio-org-id')!, c.get('user')!.id, c.req.valid('query'));

      return c.json({ success: true, data: result.items, pagination: result.pagination }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to list migrations');
    }
  })
  .get('/:migrationId', zValidator('param', ZPublicApiMigrationParam), async (c) => {
    try {
      const migration = await getMigrationService(c.req.header('cio-org-id')!, c.get('user')!.id, c.req.valid('param'));

      return c.json({ success: true, data: migration }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to get migration');
    }
  })
  .get(
    '/:migrationId/mappings',
    zValidator('param', ZPublicApiMigrationParam),
    zValidator('query', ZPublicApiMigrationMappingsQuery),
    async (c) => {
      try {
        const mappings = await listMigrationMappingsService(
          c.req.header('cio-org-id')!,
          c.get('user')!.id,
          c.req.valid('param'),
          c.req.valid('query')
        );

        return c.json({ success: true, data: mappings.items, pagination: mappings.pagination }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to list migration mappings');
      }
    }
  )
  .post(
    '/:migrationId/students',
    zValidator('param', ZPublicApiMigrationParam),
    zValidator('json', ZPublicApiAddMigrationStudents),
    async (c) => {
      try {
        const migration = await addMigrationStudentsService(
          c.req.header('cio-org-id')!,
          c.get('user')!.id,
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: migration }, 200);
      } catch (error) {
        return handleError(c, error, 'Failed to add migration students');
      }
    }
  )
  .post('/:migrationId/start', zValidator('param', ZPublicApiMigrationParam), async (c) => {
    try {
      const migration = await startMigrationService(
        c.req.header('cio-org-id')!,
        c.get('user')!.id,
        c.req.valid('param')
      );

      return c.json({ success: true, data: migration }, 202);
    } catch (error) {
      return handleError(c, error, 'Failed to start migration');
    }
  })
  .post('/:migrationId/cancel', zValidator('param', ZPublicApiMigrationParam), async (c) => {
    try {
      const migration = await cancelMigrationService(
        c.req.header('cio-org-id')!,
        c.get('user')!.id,
        c.req.valid('param')
      );

      return c.json({ success: true, data: migration }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to cancel migration');
    }
  })
  .post(
    '/:migrationId/launch',
    zValidator('param', ZPublicApiMigrationParam),
    zValidator('json', ZPublicApiLaunchMigration),
    async (c) => {
      try {
        const migration = await launchMigrationService(
          c.req.header('cio-org-id')!,
          c.get('user')!.id,
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: migration }, 202);
      } catch (error) {
        return handleError(c, error, 'Failed to launch migration');
      }
    }
  );

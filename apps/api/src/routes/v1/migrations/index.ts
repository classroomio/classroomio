import { assertPublicApiAllowed } from '@api/services/organization/automation-usage';
import { handlePublicApiError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';
import type { Context, Next } from 'hono';
import { v1MigrationMappingsRouter } from './mappings';
import { v1MigrationRunsRouter } from './migration';
import { v1MigrationUploadsRouter } from './uploads';

async function migrationPlanMiddleware(c: Context, next: Next) {
  try {
    await assertPublicApiAllowed(c.get('orgId')!);
    await next();
  } catch (error) {
    return handlePublicApiError(c, error, 'Failed to authorize migration access');
  }
}

export const v1MigrationsRouter = new Hono()
  .use('*', migrationPlanMiddleware)
  .route('/uploads', v1MigrationUploadsRouter)
  .route('/:migrationId/mappings', v1MigrationMappingsRouter)
  .route('/', v1MigrationRunsRouter);

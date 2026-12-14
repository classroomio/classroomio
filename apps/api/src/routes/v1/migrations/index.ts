import { Hono } from '@api/utils/hono';
import { v1MigrationMappingsRouter } from './mappings';
import { v1MigrationRunsRouter } from './migration';
import { v1MigrationUploadsRouter } from './uploads';

export const v1MigrationsRouter = new Hono()
  .route('/uploads', v1MigrationUploadsRouter)
  .route('/:migrationId/mappings', v1MigrationMappingsRouter)
  .route('/', v1MigrationRunsRouter);

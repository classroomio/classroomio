import { Hono } from '@api/utils/hono';
import { v1MigrationMappingsRouter } from './mappings';
import { v1MigrationRunsRouter } from './migration';

export const v1MigrationsRouter = new Hono()
  .route('/:migrationId/mappings', v1MigrationMappingsRouter)
  .route('/', v1MigrationRunsRouter);

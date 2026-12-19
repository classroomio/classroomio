import * as z from 'zod';
import { describe, expect, it } from 'vitest';

import {
  ZPublicApiAddMigrationStudents,
  ZPublicApiCreateMigration,
  ZPublicApiCreateMigrationUpload,
  ZPublicApiLaunchMigration,
  ZPublicApiMigrationMappingResponse,
  ZPublicApiMigrationMappingsQuery,
  ZPublicApiMigrationParam,
  ZPublicApiMigrationPlanResponse,
  ZPublicApiMigrationQueuedResponse,
  ZPublicApiMigrationResponse,
  ZPublicApiMigrationsQuery,
  ZPublicApiMigrationSummaryResponse,
  ZPublicApiMigrationUploadResponse
} from '../src/validation/public-api';

// The public API is versioned; a change to any of these shapes is a contract change and must be deliberate.
const schemas = {
  ZPublicApiAddMigrationStudents,
  ZPublicApiCreateMigration,
  ZPublicApiCreateMigrationUpload,
  ZPublicApiLaunchMigration,
  ZPublicApiMigrationParam,
  ZPublicApiMigrationsQuery,
  ZPublicApiMigrationMappingsQuery,
  ZPublicApiMigrationPlanResponse,
  ZPublicApiMigrationQueuedResponse,
  ZPublicApiMigrationSummaryResponse,
  ZPublicApiMigrationResponse,
  ZPublicApiMigrationMappingResponse,
  ZPublicApiCreateMigrationUpload,
  ZPublicApiMigrationUploadResponse
};

describe('public API migration contract', () => {
  it.each(Object.entries(schemas))('%s keeps its published shape', (name, schema) => {
    expect(z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' })).toMatchSnapshot(name);
  });
});

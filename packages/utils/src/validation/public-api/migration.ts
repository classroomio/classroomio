import * as z from 'zod';

import { ZMigrationPackage } from '../migration/package';
import { ZPublicApiPaginationQuery } from './pagination';

export const PUBLIC_API_MIGRATION_SOURCE_KINDS = [
  'course',
  'section',
  'lesson',
  'block',
  'exercise',
  'question',
  'student',
  'media'
] as const;

export const ZPublicApiCreateMigration = z.object({
  package: ZMigrationPackage.describe('Courses, students and skipped items to import, each with its id in the source'),
  dryRun: z.boolean().default(false).describe('When true, return the plan and write nothing'),
  idempotencyKey: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .optional()
    .describe('Repeating it returns the same run; reusing it with a different package returns 409')
});
export type TPublicApiCreateMigration = z.infer<typeof ZPublicApiCreateMigration>;

export const ZPublicApiMigrationParam = z.object({
  migrationId: z.string().uuid()
});
export type TPublicApiMigrationParam = z.infer<typeof ZPublicApiMigrationParam>;

export const ZPublicApiLaunchMigration = z.object({
  courseSourceIds: z
    .array(z.string().trim().min(1).max(255))
    .min(1)
    .max(1000)
    .optional()
    .describe('Courses to launch, by their id in the source; defaults to every course that landed'),
  publish: z.boolean().default(true).describe('Publish the courses before enrolling their students'),
  sendEmail: z.boolean().default(false).describe('Email students their welcome or invite; off by default'),
  sendWebhooks: z
    .boolean()
    .default(true)
    .describe('Send the usual member and publish webhooks; your automations may email students')
});
export type TPublicApiLaunchMigration = z.infer<typeof ZPublicApiLaunchMigration>;

export const ZPublicApiMigrationsQuery = ZPublicApiPaginationQuery;
export type TPublicApiMigrationsQuery = z.infer<typeof ZPublicApiMigrationsQuery>;

export const ZPublicApiMigrationMappingsQuery = ZPublicApiPaginationQuery.extend({
  sourceKind: z.enum(PUBLIC_API_MIGRATION_SOURCE_KINDS).optional().describe('Only mappings of this kind')
});
export type TPublicApiMigrationMappingsQuery = z.infer<typeof ZPublicApiMigrationMappingsQuery>;

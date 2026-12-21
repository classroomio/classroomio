import * as z from 'zod';

import { PUBLIC_API_MIGRATION_SOURCE_KINDS } from './migration';

// Response shapes for OpenAPI docs only; handlers don't validate against them. Timestamps are Postgres text.
const ZItemCounts = z.object({ created: z.number(), updated: z.number(), unchanged: z.number() });

const ZFailedItem = z.object({
  kind: z.enum(['exercise', 'question', 'block']),
  sourceId: z.string(),
  title: z.string(),
  reason: z.string().describe('Why it could not be imported; a failed item makes the run PARTIAL')
});

const ZSkippedItem = z.object({
  kind: z.string(),
  reason: z.string(),
  courseSourceId: z.string().optional(),
  sourceId: z.string().optional(),
  title: z.string().optional()
});

const ZFailedFile = z.object({
  uploadId: z.string().uuid(),
  fileName: z.string(),
  code: z.string(),
  message: z.string()
});

export const ZPublicApiMigrationFileResponse = z.object({
  uploadId: z.string().uuid(),
  fileName: z.string(),
  byteSize: z.number(),
  status: z.enum(['PENDING', 'ANALYZED', 'FAILED']),
  format: z.enum(['json', 'zip', 'tar_gz']).nullable().describe('Read from the bytes, not the file name'),
  sourceSystem: z.string().nullable(),
  courseCount: z.number().nullable(),
  error: z
    .object({
      code: z.string(),
      message: z.string(),
      issues: z
        .array(z.object({ path: z.string(), message: z.string() }))
        .optional()
        .describe('Up to 50 problems found in a package file or the package converted from an export')
    })
    .nullable()
});

export const ZPublicApiMigrationPlanResponse = z.object({
  courses: z.array(
    z.object({
      sourceId: z.string(),
      title: z.string(),
      action: z.enum(['create', 'update', 'unchanged']),
      counts: ZItemCounts.describe('Course, sections, lessons, blocks and exercises together'),
      failedItems: z.array(ZFailedItem),
      warnings: z.array(z.string())
    })
  ),
  students: z.object({
    total: z.number(),
    staged: z.number(),
    invalid: z.array(
      z.object({ sourceId: z.string(), email: z.string(), reason: z.enum(['STAFF_EMAIL', 'ARCHIVED_MEMBER']) })
    ),
    newSeats: z
      .number()
      .describe(
        'Staged students with a course to launch who need a new seat: new here, or pending with an expired or revoked invite'
      ),
    seatsAvailable: z.number().nullable().describe('Free seats today; null when the plan has no limit')
  }),
  warnings: z.array(z.string()),
  skipped: z.array(ZSkippedItem),
  failedFiles: z
    .array(ZFailedFile)
    .optional()
    .describe('Uploaded files that could not be used; upload them again, fixed if needed, for a new migration')
});

const ZCourseOutcome = z.object({
  sourceId: z.string(),
  title: z.string(),
  status: z.enum(['committed', 'failed']),
  courseId: z.string().uuid().optional(),
  counts: ZItemCounts.optional(),
  warnings: z.array(z.string()).optional(),
  failedItems: z.array(ZFailedItem).optional(),
  error: z.object({ code: z.string(), message: z.string() }).optional()
});

const ZStagedStudent = z.object({
  sourceId: z.string(),
  email: z.string(),
  name: z.string().optional(),
  courseSourceIds: z.array(z.string()),
  status: z.enum(['staged', 'invalid']),
  reason: z.enum(['NO_IMPORTED_COURSE', 'STAFF_EMAIL', 'ARCHIVED_MEMBER']).optional()
});

const ZLaunchCourse = z.object({
  sourceId: z.string(),
  courseId: z.string().uuid(),
  published: z.boolean(),
  error: z.object({ code: z.string(), message: z.string() }).optional(),
  enrolled: z.number(),
  invited: z.number(),
  alreadyEnrolled: z.number(),
  alreadyInvited: z.number(),
  failed: z.number()
});

const ZLaunchReport = z.object({
  courses: z.array(ZLaunchCourse),
  failedStudents: z.array(
    z.object({
      sourceId: z.string(),
      email: z.string(),
      courseSourceId: z.string(),
      reason: z
        .string()
        .describe('QUOTA_EXCEEDED: the organization had no room for this batch of students or is not taking new ones')
    })
  ),
  options: z.object({
    courseSourceIds: z.array(z.string()),
    publish: z.boolean(),
    sendEmail: z.boolean(),
    sendWebhooks: z.boolean()
  })
});

export const ZPublicApiMigrationSummaryResponse = z.object({
  id: z.string().uuid(),
  sourceSystem: z
    .string()
    .describe("From the package; 'upload' while uploaded files are analyzed, and if no package was read from them"),
  channel: z.enum(['dashboard', 'public_api', 'mcp']),
  inputKind: z.enum(['package_json', 'package_file', 'moodle', 'common_cartridge']),
  status: z.enum(['ANALYZING', 'ANALYZED', 'QUEUED', 'RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED', 'CANCELLED']),
  launchStatus: z.enum(['NOT_LAUNCHED', 'QUEUED', 'RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED']),
  counts: z.record(z.string(), z.number()),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  launchedAt: z.string().nullable(),
  cancelRequestedAt: z.string().nullable()
});

export const ZPublicApiMigrationResponse = ZPublicApiMigrationSummaryResponse.extend({
  idempotencyKey: z.string().nullable(),
  plan: ZPublicApiMigrationPlanResponse.nullable(),
  report: z
    .object({
      courses: z.array(ZCourseOutcome),
      students: z.array(ZStagedStudent),
      warnings: z.array(z.string()),
      skipped: z.array(ZSkippedItem),
      failedFiles: z.array(ZFailedFile).optional()
    })
    .nullable()
    .describe('Set when the run has finished'),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
  files: z
    .array(ZPublicApiMigrationFileResponse)
    .describe('Uploaded files in import order; empty for a package in the body'),
  launch: ZLaunchReport.nullable().describe('The most recent finished launch')
});

export const ZPublicApiMigrationQueuedResponse = z.object({
  migrationId: z.string().uuid(),
  status: z.enum(['ANALYZING', 'ANALYZED', 'QUEUED', 'RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED', 'CANCELLED'])
});

export const ZPublicApiMigrationUploadResponse = z.object({
  uploadId: z.string().uuid().describe('Send it in uploadIds to POST /migrations once the file is uploaded'),
  uploadUrl: z.string().describe('PUT the file here with Content-Type application/octet-stream and its exact size')
});

export const ZPublicApiMigrationMappingResponse = z.object({
  sourceKind: z.enum(PUBLIC_API_MIGRATION_SOURCE_KINDS),
  sourceId: z.string(),
  targetKind: z.string(),
  targetId: z.string(),
  lastRunId: z.string().uuid().nullable().describe('The run that last wrote this mapping'),
  updatedAt: z.string()
});

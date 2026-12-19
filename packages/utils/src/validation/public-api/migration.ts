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

export const MIGRATION_UPLOAD_EXTENSIONS = ['.json', '.mbz', '.imscc'] as const;

export const ZPublicApiCreateMigrationUpload = z.object({
  fileName: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .refine(
      (name) => MIGRATION_UPLOAD_EXTENSIONS.some((extension) => name.toLowerCase().endsWith(extension)),
      'Must be a .json, .mbz or .imscc file'
    )
    .describe('Name of the file: a .json package, .mbz Moodle backup or .imscc Common Cartridge export'),
  fileSize: z
    .number()
    .int()
    .min(1)
    .describe('Size in bytes; at most UPLOAD_MAX_MIGRATION_MB (500 MB by default), and 100 MB for a .json package')
});
export type TPublicApiCreateMigrationUpload = z.infer<typeof ZPublicApiCreateMigrationUpload>;

export const ZPublicApiCreateMigration = z
  .object({
    package: ZMigrationPackage.optional().describe(
      'Courses, students and skipped items to import, each with its id in the source'
    ),
    uploadIds: z
      .array(z.string().uuid())
      .min(1)
      .refine((ids) => new Set(ids).size === ids.length, 'List each file once')
      .optional()
      .describe(
        'From POST /migrations/uploads, in import order, once each file is PUT; at most UPLOAD_MAX_MIGRATION_FILES (50 by default)'
      ),
    dryRun: z.boolean().default(false).describe('When true, return the plan and write nothing; package only'),
    idempotencyKey: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .optional()
      .describe('Repeating it returns the same run; reusing it with a different package returns 409')
  })
  .refine((body) => (body.package === undefined) !== (body.uploadIds === undefined), {
    message: 'Send either package or uploadIds',
    path: ['package']
  })
  .refine((body) => !(body.dryRun && body.uploadIds), {
    message: 'Uploaded files are always analyzed first; read the plan from the migration',
    path: ['dryRun']
  });
export type TPublicApiCreateMigration = z.infer<typeof ZPublicApiCreateMigration>;

const ZPublicApiMigrationStudent = z
  .object({
    sourceId: z.string().trim().min(1).max(255).describe('Stable identifier for this student in the source system'),
    email: z.string().trim().pipe(z.email().max(254)).describe('Student email address'),
    name: z.string().trim().min(1).max(255).optional().describe('Student name'),
    enrollments: z
      .array(
        z.strictObject({
          courseSourceId: z.string().trim().min(1).max(255).describe('Imported course sourceId')
        })
      )
      .min(1)
      .max(1000)
      .describe('Courses to stage this student for')
  })
  .strict();

export const ZPublicApiAddMigrationStudents = z
  .object({
    students: z
      .array(ZPublicApiMigrationStudent)
      .min(1)
      .max(1000)
      .describe('Students and their imported course enrollments')
  })
  .strict()
  .superRefine(({ students }, ctx) => {
    const sourceIds = new Set<string>();
    const emails = new Set<string>();

    students.forEach((student, studentIndex) => {
      const email = student.email.trim().toLowerCase();
      if (sourceIds.has(student.sourceId)) {
        ctx.addIssue({ code: 'custom', path: ['students', studentIndex, 'sourceId'], message: 'Duplicate sourceId' });
      }
      if (emails.has(email)) {
        ctx.addIssue({ code: 'custom', path: ['students', studentIndex, 'email'], message: 'Duplicate email' });
      }
      sourceIds.add(student.sourceId);
      emails.add(email);

      const courseSourceIds = new Set<string>();
      student.enrollments.forEach((enrollment, enrollmentIndex) => {
        if (courseSourceIds.has(enrollment.courseSourceId)) {
          ctx.addIssue({
            code: 'custom',
            path: ['students', studentIndex, 'enrollments', enrollmentIndex, 'courseSourceId'],
            message: 'Duplicate course enrollment'
          });
        }
        courseSourceIds.add(enrollment.courseSourceId);
      });
    });
  });
export type TPublicApiAddMigrationStudents = z.infer<typeof ZPublicApiAddMigrationStudents>;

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

import { classroomio, type InferResponseType } from '$lib/utils/services/api';

export type CreateMigrationUploadRequest = typeof classroomio.organization.migrations.uploads.$post;
export type CreateMigrationRequest = typeof classroomio.organization.migrations.$post;
export type GetMigrationRequest = (typeof classroomio.organization.migrations)[':migrationId']['$get'];
export type AddMigrationStudentsRequest =
  (typeof classroomio.organization.migrations)[':migrationId']['students']['$post'];
export type StartMigrationRequest = (typeof classroomio.organization.migrations)[':migrationId']['start']['$post'];
export type CancelMigrationRequest = (typeof classroomio.organization.migrations)[':migrationId']['cancel']['$post'];
export type LaunchMigrationRequest = (typeof classroomio.organization.migrations)[':migrationId']['launch']['$post'];

export type GetMigrationSuccess = Extract<InferResponseType<GetMigrationRequest>, { success: true }>;
export type MigrationDetail = GetMigrationSuccess['data'];
export type MigrationPlanCourse = {
  sourceId: string;
  title: string;
  action: 'create' | 'update' | 'unchanged';
  counts: { created: number; updated: number; unchanged: number };
  warnings: string[];
  failedItems: MigrationIssue[];
};
export type MigrationIssue = { label: string; reason: string };
export type MigrationPlanStudents = {
  staged: number;
  newSeats: number;
  seatsAvailable: number | null;
  invalid: MigrationIssue[];
};
export type MigrationPlan = Omit<
  NonNullable<MigrationDetail['plan']>,
  'courses' | 'students' | 'warnings' | 'skipped'
> & {
  courses: MigrationPlanCourse[];
  students: MigrationPlanStudents;
  warnings: string[];
  skipped: MigrationIssue[];
};
export type MigrationStudentInput = Parameters<AddMigrationStudentsRequest>[0]['json']['students'][number];
export type MigrationCourseTarget = Pick<MigrationPlan['courses'][number], 'sourceId' | 'title'>;

export type StudentCsvErrorCode =
  | 'file_too_large'
  | 'invalid_csv'
  | 'missing_columns'
  | 'empty_csv'
  | 'too_many_rows'
  | 'too_many_students'
  | 'invalid_email'
  | 'missing_fields'
  | 'unknown_course'
  | 'ambiguous_course'
  | 'conflicting_name';

export type StudentCsvParseResult =
  | { success: true; students: MigrationStudentInput[] }
  | { success: false; code: StudentCsvErrorCode; row?: number };

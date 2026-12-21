import type { MigrationPlan, MigrationPlanCourse, MigrationPlanStudents } from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isMigrationPlanCourse(value: unknown): value is MigrationPlanCourse {
  if (!isRecord(value) || !isRecord(value.counts)) return false;

  return (
    typeof value.sourceId === 'string' &&
    typeof value.title === 'string' &&
    (value.action === 'create' || value.action === 'update' || value.action === 'unchanged') &&
    isNumber(value.counts.created) &&
    isNumber(value.counts.updated) &&
    isNumber(value.counts.unchanged) &&
    Array.isArray(value.warnings) &&
    value.warnings.every((warning) => typeof warning === 'string')
  );
}

function isMigrationPlanStudents(value: unknown): value is MigrationPlanStudents {
  return (
    isRecord(value) &&
    isNumber(value.staged) &&
    isNumber(value.newSeats) &&
    (value.seatsAvailable === null || isNumber(value.seatsAvailable))
  );
}

/** The course is in the workspace and nothing in the file would add to it or change it. */
export function isCourseAlreadyImported(course: MigrationPlanCourse) {
  return course.action !== 'create' && course.counts.created === 0 && course.counts.updated === 0;
}

export function parseMigrationPlan(value: unknown): MigrationPlan | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.courses) ||
    !value.courses.every(isMigrationPlanCourse) ||
    !Array.isArray(value.warnings) ||
    !value.warnings.every((warning) => typeof warning === 'string') ||
    !isMigrationPlanStudents(value.students)
  ) {
    return null;
  }

  return {
    ...value,
    courses: value.courses,
    students: value.students,
    warnings: value.warnings
  };
}

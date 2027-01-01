import type { MigrationIssue, MigrationPlan, MigrationPlanCourse, MigrationPlanStudents } from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function readIssues(value: unknown, labelKeys: string[]): MigrationIssue[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item) => {
    if (!isRecord(item) || typeof item.reason !== 'string') return [];

    const label = labelKeys.map((key) => item[key]).find((text) => typeof text === 'string' && text !== '');

    return typeof label === 'string' ? [{ label, reason: item.reason }] : [];
  });
}

function isMigrationPlanCourse(value: unknown): value is Omit<MigrationPlanCourse, 'failedItems'> {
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

function isMigrationPlanStudents(value: unknown): value is Omit<MigrationPlanStudents, 'invalid'> {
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

  const courses = value.courses.map((course) => {
    const failedItems = 'failedItems' in course ? readIssues(course.failedItems, ['title', 'sourceId']) : [];

    return { ...course, failedItems };
  });
  const invalidStudents = 'invalid' in value.students ? readIssues(value.students.invalid, ['email']) : [];
  const skipped = readIssues(value.skipped, ['title', 'sourceId', 'kind']);

  return {
    ...value,
    courses,
    students: { ...value.students, invalid: invalidStudents },
    warnings: value.warnings,
    skipped
  };
}

/** Everything in the file the import leaves out. */
export function getPlanLosses(plan: MigrationPlan): MigrationIssue[] {
  return [...plan.courses.flatMap((course) => course.failedItems), ...plan.skipped];
}

/** Courses a launch could not publish or open, each labelled with its title. */
export function getLaunchCourseErrors(launch: unknown, titleBySourceId: Map<string, string>): MigrationIssue[] {
  if (!isRecord(launch) || !Array.isArray(launch.courses)) return [];

  return launch.courses.flatMap((course) => {
    if (!isRecord(course) || typeof course.sourceId !== 'string') return [];
    if (!isRecord(course.error) || typeof course.error.message !== 'string') return [];

    const label = titleBySourceId.get(course.sourceId) ?? course.sourceId;

    return [{ label, reason: course.error.message }];
  });
}

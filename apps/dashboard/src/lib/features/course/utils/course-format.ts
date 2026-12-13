import type { Course } from './types';

export function isSingleActivityCourse(
  course: Pick<Course, 'format'> | { format?: string | null } | null | undefined
): boolean {
  return course?.format === 'single_activity';
}

type TranslateWithValues = (key: string, values?: Record<string, unknown>) => string;

function readCount(value: unknown): number | null {
  return typeof value === 'number' ? value : null;
}

/**
 * Card copy for a course's packages: `contentSummary` replaces the lesson and
 * exercise counts on single-package courses, `activityCountLabel` sits beside
 * them on standard courses that also hold packages.
 */
export function getCourseContentSummaryLabels(
  course: object,
  translate: TranslateWithValues
): { contentSummary?: string; activityCountLabel?: string } {
  const fields = course as Partial<Record<'format' | 'moduleCount' | 'totalModules' | 'activityCount', unknown>>;

  if (fields.format === 'single_activity') {
    const moduleCount = readCount(fields.moduleCount) ?? readCount(fields.totalModules);
    const contentSummary =
      moduleCount !== null
        ? translate('courses.course_card.scorm_modules', { count: moduleCount })
        : translate('courses.course_card.scorm_course');

    return { contentSummary };
  }

  const activityCount = readCount(fields.activityCount) ?? 0;
  if (activityCount <= 0) return {};

  return { activityCountLabel: translate('courses.course_card.activities_count', { count: activityCount }) };
}

import type { CourseOrigin, CourseOriginKind } from './types';

const LEARNING_PATH_ROUTE = /^\/paths\/[^/]+(?:\/(?!courses(?:\/|$))[^?#]*)?$/;
const COHORT_ROUTE = /^\/cohorts\/[^/]+(?:\/.*)?$/;

/**
 * Returns the hub a course was opened from when `pathname` is an admin learning path or cohort page, else null.
 * Learner path mirrors (`/paths/:id/courses/...`) are not hubs.
 */
export function getCourseOriginKind(pathname: string): CourseOriginKind | null {
  if (LEARNING_PATH_ROUTE.test(pathname)) return 'learning-path';
  if (COHORT_ROUTE.test(pathname)) return 'cohort';

  return null;
}

function isInsideCourse(pathname: string, courseId: string) {
  const courseRoot = `/courses/${courseId}`;

  return pathname === courseRoot || pathname.startsWith(`${courseRoot}/`);
}

/**
 * Decides which hub the course sidebar should link back to after a navigation into or within `courseId`.
 * Keeps `current` while the user stays inside the course, records a learning path or cohort page they arrived
 * from, and forgets the origin when they arrive from anywhere else.
 */
export function getNextCourseOrigin(courseId: string, from: URL | null, current: CourseOrigin | null) {
  const currentForCourse = current?.courseId === courseId ? current : null;

  if (!from || isInsideCourse(from.pathname, courseId)) return currentForCourse;

  const kind = getCourseOriginKind(from.pathname);
  if (!kind) return null;

  const origin: CourseOrigin = { courseId, kind, href: `${from.pathname}${from.search}` };

  return origin;
}

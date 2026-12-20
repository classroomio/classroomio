import type { EnrolledPath } from '@/feature/learning-path/types/learning-path';

export type PathMembership = { pathId: string; pathName: string; position: number; total: number };

/** The first enrolled path that contains the course, with the course's 1-based place in it. */
export function pathMembershipOf(courseId: string, paths: EnrolledPath[]): PathMembership | null {
  for (const path of paths) {
    const index = path.courses.findIndex((course) => course.courseId === courseId);
    if (index < 0) continue;

    return { pathId: path.id, pathName: path.name, position: index + 1, total: path.courses.length };
  }

  return null;
}

/** Ids of every course that belongs to one of the learner's paths. */
export function pathCourseIdsOf(paths: EnrolledPath[]) {
  return new Set(paths.flatMap((path) => path.courses.map((course) => course.courseId)));
}

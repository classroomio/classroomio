import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { getCourseDurationInputs } from '@cio/db/queries/course';
import { getCourseIdsInPath, type TPathCourseScope } from '@cio/db/queries/learning-path';
import { resolveCourseMinutes, resolvePathMinutes } from '@cio/utils/functions/learning-path-course-rules';

/** Minutes to complete each course: the admin estimate, else the computed one. */
export async function getCourseMinutes(courseIds: string[], dbClient: DbOrTxClient = db): Promise<Map<string, number>> {
  const inputs = await getCourseDurationInputs(courseIds, dbClient);
  const minutes = new Map<string, number>();

  for (const courseId of courseIds) {
    const courseInputs = inputs.get(courseId);
    minutes.set(courseId, courseInputs ? resolveCourseMinutes(courseInputs.estimatedMinutes, courseInputs) : 0);
  }

  return minutes;
}

export interface TPathDuration {
  /** What learners see: the override when set, else the sum of visible courses. */
  minutes: number;
  /** The sum of visible courses, ignoring the override. */
  computedMinutes: number;
}

/** Time to complete each path, from its learner-visible courses. */
export async function getPathDurations(
  paths: Array<{ id: string; durationMinutesOverride: number | null }>,
  dbClient: DbOrTxClient = db,
  scope: TPathCourseScope = 'visible'
): Promise<Map<string, TPathDuration>> {
  const courseIdsByPath = new Map(
    await Promise.all(paths.map(async (path) => [path.id, await getCourseIdsInPath(path.id, dbClient, scope)] as const))
  );
  const allCourseIds = [...new Set([...courseIdsByPath.values()].flat())];
  const courseMinutes = await getCourseMinutes(allCourseIds, dbClient);
  const durations = new Map<string, TPathDuration>();

  for (const path of paths) {
    const minutesPerCourse = (courseIdsByPath.get(path.id) ?? []).map((courseId) => courseMinutes.get(courseId) ?? 0);
    const computedMinutes = resolvePathMinutes(null, minutesPerCourse);

    durations.set(path.id, {
      minutes: resolvePathMinutes(path.durationMinutesOverride, minutesPerCourse),
      computedMinutes
    });
  }

  return durations;
}

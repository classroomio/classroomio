import * as schema from '@db/schema';

import { asc, inArray } from 'drizzle-orm';

import { db } from '@db/drizzle';

/** Course ids of each learning path, in path order, keyed by path id. Paths with no courses are absent. */
export async function listLearningPathCourseIds(pathIds: string[]): Promise<Map<string, string[]>> {
  const byPath = new Map<string, string[]>();
  if (pathIds.length === 0) return byPath;

  try {
    const rows = await db
      .select({ pathId: schema.learningPathCourse.pathId, courseId: schema.learningPathCourse.courseId })
      .from(schema.learningPathCourse)
      .where(inArray(schema.learningPathCourse.pathId, pathIds))
      .orderBy(asc(schema.learningPathCourse.pathId), asc(schema.learningPathCourse.order));

    for (const row of rows) {
      const courses = byPath.get(row.pathId) ?? [];
      courses.push(row.courseId);
      byPath.set(row.pathId, courses);
    }

    return byPath;
  } catch (error) {
    console.error('listLearningPathCourseIds error:', error);
    throw new Error('Failed to list learning path courses');
  }
}

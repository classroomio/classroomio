import type { TLearningPathCourseRow } from '@cio/db/queries/learning-path/learning-path';
import { COURSE_LEVELS, type TCourseLevel } from '@cio/utils/constants/course-level';
import { resolveCourseFacts } from '@cio/utils/functions/course-facts';

export type LearningPathFacts = { durationMinutes: number | null; level: TCourseLevel | null };

/**
 * Length and level of a path from its published courses: the sum of the known course durations and the hardest
 * course level. Each is null when no course has one.
 */
export function learningPathFacts(courses: TLearningPathCourseRow[]): LearningPathFacts {
  let durationMinutes: number | null = null;
  let levelIndex = -1;

  for (const course of courses) {
    if (!course.isPublished) continue;

    const facts = resolveCourseFacts(course.metadata, course.videoSeconds, null);
    if (facts.durationMinutes !== null) durationMinutes = (durationMinutes ?? 0) + facts.durationMinutes;
    if (facts.level !== null) levelIndex = Math.max(levelIndex, COURSE_LEVELS.indexOf(facts.level));
  }

  return { durationMinutes, level: COURSE_LEVELS[levelIndex] ?? null };
}

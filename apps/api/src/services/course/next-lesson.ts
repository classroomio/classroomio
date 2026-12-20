import type { CourseLessonCompletionRow } from '@cio/db/queries/lesson';

export type NextLesson = { id: string; position: number };

/**
 * The first incomplete lesson of each course with its 1-based position among the course's lessons. Rows must be in
 * outline order within each course; courses with every lesson complete are left out.
 */
export function nextLessonsByCourse(rows: CourseLessonCompletionRow[]): Map<string, NextLesson> {
  const positions = new Map<string, number>();
  const next = new Map<string, NextLesson>();

  for (const row of rows) {
    const position = (positions.get(row.courseId) ?? 0) + 1;
    positions.set(row.courseId, position);
    if (row.isComplete || next.has(row.courseId)) continue;

    next.set(row.courseId, { id: row.lessonId, position });
  }

  return next;
}

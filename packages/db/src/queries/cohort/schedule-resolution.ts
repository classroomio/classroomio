import * as schema from '@db/schema';

import { and, eq, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import type { TCohortCourseOverrideField } from '@db/schema';

/** The cohort link that owns an enrollment group. Join on `enrollmentLink.groupId = <groupmember>.groupId`. */
export const enrollmentLink = alias(schema.cohortCourse, 'enrollment_link');

/** The link's override for the lesson or exercise in the row. */
export const enrollmentOverride = alias(schema.cohortCourseItemOverride, 'enrollment_override');

/** Join condition for `enrollmentOverride` on a lesson. */
export function lessonOverrideJoinSql(lessonIdColumn: SQLWrapper): SQL {
  return and(
    eq(enrollmentOverride.cohortCourseId, enrollmentLink.id),
    sql`${enrollmentOverride.lessonId} = ${lessonIdColumn}`
  )!;
}

/** Join condition for `enrollmentOverride` on an exercise. */
export function exerciseOverrideJoinSql(exerciseIdColumn: SQLWrapper): SQL {
  return and(
    eq(enrollmentOverride.cohortCourseId, enrollmentLink.id),
    sql`${enrollmentOverride.exerciseId} = ${exerciseIdColumn}`
  )!;
}

const OVERRIDE_COLUMN = {
  lessonAt: enrollmentOverride.lessonAt,
  callUrl: enrollmentOverride.callUrl,
  recordingUrl: enrollmentOverride.recordingUrl,
  sessionDurationMinutes: enrollmentOverride.sessionDurationMinutes,
  dueBy: enrollmentOverride.dueBy,
  isUnlocked: enrollmentOverride.isUnlocked,
  unlockAt: enrollmentOverride.unlockAt
} as const;

/**
 * A schedule field as the enrollment sees it: null when the link cleared it, else the link's value, else `base`.
 * With no override row joined, this is `base`.
 */
export function resolvedScheduleSql<T>(field: TCohortCourseOverrideField, base: SQLWrapper | null): SQL<T | null> {
  const baseValue = base ?? sql`null`;

  return sql<T | null>`(case when ${field}::text = any(${enrollmentOverride.clearedFields}) then null else coalesce(${OVERRIDE_COLUMN[field]}, ${baseValue}) end)`;
}

import * as schema from '@db/schema';

import { sql, type SQL } from 'drizzle-orm';

import { ROLE } from '@cio/utils/constants/roles';
import { db } from '@db/drizzle';

const DAY_MS = 24 * 60 * 60 * 1000;

export const NEW_LEARNER_WINDOW_DAYS = 7;

export type EnrollmentOutcomeStats = {
  newLearners: number;
  completionRate: number;
  completionRateBefore: number | null;
  medianDaysToFinish: number | null;
  completions: number;
};

function idList(ids: string[]): SQL {
  return sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `
  );
}

function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

/**
 * Student enrollments in the given courses: distinct learners who enrolled in the last
 * {@link NEW_LEARNER_WINDOW_DAYS} days, the share of enrollments completed now and as of that window's start (null
 * when no enrollment existed then), and the median whole days from enrolling to completing.
 */
export async function getEnrollmentOutcomeStats(
  courseIds: string[],
  now: Date = new Date()
): Promise<EnrollmentOutcomeStats> {
  const empty = {
    newLearners: 0,
    completionRate: 0,
    completionRateBefore: null,
    medianDaysToFinish: null,
    completions: 0
  };
  if (courseIds.length === 0) return empty;

  try {
    const nowIso = now.toISOString();
    const windowStartIso = new Date(now.getTime() - NEW_LEARNER_WINDOW_DAYS * DAY_MS).toISOString();
    const [row] = await db.execute<{
      new_learners: number;
      enrollments: number;
      completed: number;
      enrollments_before: number;
      completed_before: number;
      median_days: number | string | null;
      completions: number;
    }>(sql`
      WITH enrollments AS (
        SELECT gm.profile_id, gm.created_at, gm.completed_at
        FROM ${schema.groupmember} gm
        JOIN ${schema.course} c ON c.group_id = gm.group_id
        WHERE c.id IN (${idList(courseIds)}) AND gm.role_id = ${ROLE.STUDENT} AND gm.profile_id IS NOT NULL
      )
      SELECT
        count(DISTINCT profile_id) FILTER (WHERE created_at >= ${windowStartIso}::timestamptz)::int AS new_learners,
        count(*) FILTER (WHERE created_at IS NULL OR created_at <= ${nowIso}::timestamptz)::int AS enrollments,
        count(*) FILTER (WHERE completed_at IS NOT NULL AND completed_at <= ${nowIso}::timestamptz)::int AS completed,
        count(*) FILTER (WHERE created_at IS NULL OR created_at < ${windowStartIso}::timestamptz)::int
          AS enrollments_before,
        count(*) FILTER (WHERE completed_at IS NOT NULL AND completed_at < ${windowStartIso}::timestamptz)::int
          AS completed_before,
        percentile_cont(0.5) WITHIN GROUP (
          ORDER BY floor(extract(epoch FROM (completed_at - created_at)) / 86400)
        ) FILTER (WHERE completed_at IS NOT NULL AND created_at IS NOT NULL AND completed_at >= created_at)
          AS median_days,
        count(*) FILTER (WHERE completed_at IS NOT NULL AND created_at IS NOT NULL AND completed_at >= created_at)::int
          AS completions
      FROM enrollments
    `);

    if (!row) return empty;

    const enrollments = Number(row.enrollments ?? 0);
    const enrollmentsBefore = Number(row.enrollments_before ?? 0);
    const completed = Number(row.completed ?? 0);
    const completedBefore = Number(row.completed_before ?? 0);
    const medianDays = row.median_days === null || row.median_days === undefined ? null : Number(row.median_days);

    return {
      newLearners: Number(row.new_learners ?? 0),
      completionRate: percent(completed, enrollments),
      completionRateBefore: enrollmentsBefore > 0 ? percent(completedBefore, enrollmentsBefore) : null,
      medianDaysToFinish: medianDays === null ? null : Math.round(medianDays),
      completions: Number(row.completions ?? 0)
    };
  } catch (error) {
    console.error('getEnrollmentOutcomeStats error:', error);
    throw new Error('Failed to compute enrollment outcome stats');
  }
}

/** Student enrollments created on or after `since` in each of the given courses. Courses with none are left out. */
export async function countNewEnrollmentsByCourse(courseIds: string[], since: Date): Promise<Map<string, number>> {
  if (courseIds.length === 0) return new Map();

  try {
    const rows = await db.execute<{ course_id: string; enrollments: number | string }>(sql`
      SELECT c.id AS course_id, count(*)::int AS enrollments
      FROM ${schema.groupmember} gm
      JOIN ${schema.course} c ON c.group_id = gm.group_id
      WHERE c.id IN (${idList(courseIds)})
        AND gm.role_id = ${ROLE.STUDENT}
        AND gm.created_at >= ${since.toISOString()}::timestamptz
      GROUP BY c.id
    `);

    return new Map(rows.map((row) => [row.course_id, Number(row.enrollments ?? 0)]));
  } catch (error) {
    console.error('countNewEnrollmentsByCourse error:', error);
    throw new Error('Failed to count new enrollments by course');
  }
}

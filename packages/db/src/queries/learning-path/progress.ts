import { and, count, eq, inArray, isNull, ne, sql } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';

import * as schema from '../../schema';
import { complianceCycleIsCompleteSql, courseIsCompleteSql } from '../course/learner-progress';
import { isActivityCompletedSql, isExerciseCompletedSql, submissionScoreReachesSql } from '../course/progression';
import { pathCourseIsActiveSql, pathCoursePositionSql } from './learning-path-course';

export interface TCourseCompletionStats {
  totalLessons: number;
  completedLessons: number;
  totalExercises: number;
  completedExercises: number;
  totalActivities: number;
  completedActivities: number;
  /** What completion evaluation recorded: the member's `completed_at`, or the current compliance cycle. */
  isRecordedComplete: boolean;
  /**
   * Whether the course stops holding back the courses after it in a path: recorded complete, or
   * nothing to complete (`pathCourseClearsOrderSql`). Whether it counts as done for the learner
   * also depends on whether they reached it (`isPathCourseDone` in core).
   */
  isComplete: boolean;
}

/**
 * Checks whether a student has completed a course for learning path purposes.
 * Single source of truth for exercise completion is `isExerciseCompletedSql`.
 * Totals are read live from `lesson_completion` and `submission` for progress
 * display, but `isRecordedComplete` is what completion evaluation recorded
 * (`courseIsCompleteSql` over the member's `completed_at` and their current
 * compliance cycle), so the cache, the journey and the enrolled feed agree.
 * Lessons and exercises with `completionPolicy: 'none'` are excluded from every
 * count, as in course completion evaluation. Course activities (SCORM
 * packages) always count. A course with no counted lessons, exercises or
 * activities is `isComplete` without a recorded completion: the certification
 * rule requires content, so it could never record completion and would
 * otherwise lock every course after it in a path for good.
 */
export async function getCourseCompletionStatsForProfile(
  courseId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<TCourseCompletionStats> {
  try {
    const statsByCourseId = await listCourseCompletionStatsForProfile([courseId], profileId, dbClient);

    return statsByCourseId.get(courseId)!;
  } catch (error) {
    console.error('getCourseCompletionStatsForProfile error:', error);
    throw new Error(
      `Failed to get course completion stats for course "${courseId}" and profile "${profileId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

type TCourseCountRow = { courseId: string | null; count: number };

function countsByCourseId(rows: TCourseCountRow[]): Map<string, number> {
  return new Map(rows.flatMap((row) => (row.courseId ? [[row.courseId, Number(row.count)] as const] : [])));
}

/**
 * `getCourseCompletionStatsForProfile` for many courses at once: the same seven reads, each grouped
 * by course, so a path's courses cost seven queries instead of seven per course. Returns an entry for
 * every requested id; a course with no rows gets zero counts, as the single-course read does.
 */
export async function listCourseCompletionStatsForProfile(
  courseIds: string[],
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<Map<string, TCourseCompletionStats>> {
  const uniqueCourseIds = [...new Set(courseIds)];
  if (uniqueCourseIds.length === 0) return new Map();

  try {
    const lessonsTotalRows = await dbClient
      .select({ courseId: schema.lesson.courseId, count: count(schema.lesson.id) })
      .from(schema.lesson)
      .where(and(inArray(schema.lesson.courseId, uniqueCourseIds), ne(schema.lesson.completionPolicy, 'none')))
      .groupBy(schema.lesson.courseId);

    const lessonsCompletedRows = await dbClient
      .select({ courseId: schema.lesson.courseId, count: count(schema.lessonCompletion.id) })
      .from(schema.lessonCompletion)
      .innerJoin(schema.lesson, eq(schema.lessonCompletion.lessonId, schema.lesson.id))
      .where(
        and(
          inArray(schema.lesson.courseId, uniqueCourseIds),
          ne(schema.lesson.completionPolicy, 'none'),
          eq(schema.lessonCompletion.profileId, profileId),
          eq(schema.lessonCompletion.isComplete, true)
        )
      )
      .groupBy(schema.lesson.courseId);

    const exercisesTotalRows = await dbClient
      .select({ courseId: schema.exercise.courseId, count: count(schema.exercise.id) })
      .from(schema.exercise)
      .where(and(inArray(schema.exercise.courseId, uniqueCourseIds), ne(schema.exercise.completionPolicy, 'none')))
      .groupBy(schema.exercise.courseId);

    const exercisesCompletedRows = await dbClient
      .select({ courseId: schema.exercise.courseId, count: count(schema.exercise.id) })
      .from(schema.exercise)
      .where(
        and(
          inArray(schema.exercise.courseId, uniqueCourseIds),
          ne(schema.exercise.completionPolicy, 'none'),
          isExerciseCompletedSql('exercise', { profileId })
        )
      )
      .groupBy(schema.exercise.courseId);

    const activitiesTotalRows = await dbClient
      .select({ courseId: schema.courseActivity.courseId, count: count(schema.courseActivity.id) })
      .from(schema.courseActivity)
      .where(inArray(schema.courseActivity.courseId, uniqueCourseIds))
      .groupBy(schema.courseActivity.courseId);

    const activitiesCompletedRows = await dbClient
      .select({ courseId: schema.courseActivity.courseId, count: count(schema.courseActivity.id) })
      .from(schema.courseActivity)
      .where(
        and(
          inArray(schema.courseActivity.courseId, uniqueCourseIds),
          isActivityCompletedSql('course_activity', profileId)
        )
      )
      .groupBy(schema.courseActivity.courseId);

    const courseIdList = sql.join(
      uniqueCourseIds.map((courseId) => sql`${courseId}`),
      sql`, `
    );
    const recordedRows = await dbClient.execute<{ course_id: string; is_complete: boolean }>(sql`
      SELECT c.id AS course_id, ${courseIsCompleteSql({
        courseType: sql`c.type::text`,
        memberCompletedAt: sql`(SELECT gm.completed_at FROM ${schema.groupmember} gm
          WHERE gm.group_id = c.group_id AND gm.profile_id = ${profileId})`,
        complianceCycleComplete: sql`(SELECT ${complianceCycleIsCompleteSql(sql`ccr`)}
          FROM ${schema.courseCompletionRecord} ccr
          WHERE ccr.course_id = c.id AND ccr.profile_id = ${profileId}
          ORDER BY ccr.cycle_number DESC LIMIT 1)`
      })} AS is_complete
      FROM ${schema.course} c
      WHERE c.id IN (${courseIdList})
    `);

    const lessonsTotal = countsByCourseId(lessonsTotalRows);
    const lessonsCompleted = countsByCourseId(lessonsCompletedRows);
    const exercisesTotal = countsByCourseId(exercisesTotalRows);
    const exercisesCompleted = countsByCourseId(exercisesCompletedRows);
    const activitiesTotal = countsByCourseId(activitiesTotalRows);
    const activitiesCompleted = countsByCourseId(activitiesCompletedRows);
    const recordedCourseIds = new Set(recordedRows.filter((row) => row.is_complete).map((row) => row.course_id));

    return new Map(
      uniqueCourseIds.map((courseId) => {
        const totalLessons = lessonsTotal.get(courseId) ?? 0;
        const totalExercises = exercisesTotal.get(courseId) ?? 0;
        const totalActivities = activitiesTotal.get(courseId) ?? 0;
        const isRecordedComplete = recordedCourseIds.has(courseId);
        const hasNoRequiredItems = totalLessons + totalExercises + totalActivities === 0;
        const stats: TCourseCompletionStats = {
          totalLessons,
          completedLessons: lessonsCompleted.get(courseId) ?? 0,
          totalExercises,
          completedExercises: exercisesCompleted.get(courseId) ?? 0,
          totalActivities,
          completedActivities: activitiesCompleted.get(courseId) ?? 0,
          isRecordedComplete,
          isComplete: isRecordedComplete || hasNoRequiredItems
        };

        return [courseId, stats] as const;
      })
    );
  } catch (error) {
    console.error('listCourseCompletionStatsForProfile error:', error);
    throw new Error(
      `Failed to list course completion stats for profile "${profileId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export interface TRequiredExerciseCheck {
  exerciseId: string;
  passThreshold: number;
}

export interface TRequiredExerciseOutcome {
  passed: boolean;
  /** Graded, failed, and the exercise allows no further attempt. */
  attemptsExhausted: boolean;
}

/**
 * Whether a learner passed each required exercise at the given pass mark, and whether they are out
 * of attempts. Exercises the learner never submitted are neither passed nor exhausted.
 */
export async function getRequiredExerciseOutcomes(
  profileId: string,
  checks: TRequiredExerciseCheck[],
  dbClient: DbOrTxClient = db
): Promise<Map<string, TRequiredExerciseOutcome>> {
  const outcomes = new Map<string, TRequiredExerciseOutcome>();
  if (checks.length === 0) return outcomes;

  try {
    const requiredValues = sql.join(
      checks.map((check) => sql`(${check.exerciseId}::uuid, ${check.passThreshold}::int)`),
      sql`, `
    );

    const rows = await dbClient.execute<{ exercise_id: string; passed: boolean; attempts_exhausted: boolean }>(sql`
      WITH required (exercise_id, threshold) AS (VALUES ${requiredValues})
      SELECT required.exercise_id::text AS exercise_id,
        COALESCE(BOOL_OR(${submissionScoreReachesSql('ex', 'cs', sql`required.threshold`)}), false) AS passed,
        (
          NOT ex.allow_multiple_attempts
          AND COUNT(cs.id) FILTER (WHERE cs.grading_state = 'completed') > 0
          AND COUNT(cs.id) FILTER (WHERE cs.grading_state <> 'completed') = 0
        ) AS attempts_exhausted
      FROM required
      JOIN ${schema.exercise} ex ON ex.id = required.exercise_id
      JOIN ${schema.course} c ON c.id = ex.course_id
      LEFT JOIN ${schema.groupmember} gm ON gm.group_id = c.group_id AND gm.profile_id = ${profileId}
      LEFT JOIN ${schema.submission} cs ON cs.exercise_id = ex.id AND cs.submitted_by = gm.id
      GROUP BY required.exercise_id, ex.allow_multiple_attempts
    `);

    for (const row of rows) {
      outcomes.set(row.exercise_id, {
        passed: Boolean(row.passed),
        attemptsExhausted: !row.passed && Boolean(row.attempts_exhausted)
      });
    }

    return outcomes;
  } catch (error) {
    console.error('getRequiredExerciseOutcomes error:', error);
    throw new Error(
      `Failed to get required exercise outcomes: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export type TPathCourseFunnelStat = {
  learningPathCourseId: string;
  courseId: string;
  title: string;
  order: number;
  completedCount: number;
};

/**
 * Computes course completion funnel stats across active members in a path
 * using the `learning_path_member_course` progress rollup cache table.
 * Removed members keep their cache rows, so join the member table and count
 * only active member rows. Runs as a single aggregated query rather than
 * N*M individual queries.
 */
export async function getPathCourseFunnelStats(
  learningPathId: string,
  dbClient: DbOrTxClient = db
): Promise<TPathCourseFunnelStat[]> {
  try {
    const rows = await dbClient
      .select({
        learningPathCourseId: schema.learningPathCourse.id,
        courseId: schema.learningPathCourse.courseId,
        title: schema.course.title,
        order: sql<number>`${pathCoursePositionSql()}`,
        completedCount: count(schema.learningPathMember.id)
      })
      .from(schema.learningPathCourse)
      .innerJoin(schema.course, eq(schema.learningPathCourse.courseId, schema.course.id))
      .leftJoin(
        schema.learningPathMemberCourse,
        and(
          eq(schema.learningPathMemberCourse.learningPathCourseId, schema.learningPathCourse.id),
          eq(schema.learningPathMemberCourse.status, 'COMPLETED')
        )
      )
      .leftJoin(
        schema.learningPathMember,
        and(
          eq(schema.learningPathMember.id, schema.learningPathMemberCourse.learningPathMemberId),
          isNull(schema.learningPathMember.removedAt)
        )
      )
      .where(and(eq(schema.learningPathCourse.learningPathId, learningPathId), pathCourseIsActiveSql()))
      .groupBy(
        schema.learningPathCourse.id,
        schema.learningPathCourse.courseId,
        schema.course.title,
        schema.learningPathCourse.order
      )
      .orderBy(schema.learningPathCourse.order);

    return rows.map((r) => ({
      learningPathCourseId: r.learningPathCourseId,
      courseId: r.courseId,
      title: r.title,
      order: r.order,
      completedCount: Number(r.completedCount ?? 0)
    }));
  } catch (error) {
    console.error('getPathCourseFunnelStats error:', error);
    throw new Error(
      `Failed to get course funnel stats for learning path "${learningPathId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

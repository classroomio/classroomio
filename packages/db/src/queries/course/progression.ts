import * as schema from '@db/schema';

import { and, eq, isNull, ne, or, sql, type SQL } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';

/** A member reference is either a literal id or a column correlated to the outer row. */
export type ExerciseCompletionMember = { profileId: string | SQL<string> } | { groupMemberId: string | SQL<string> };

/** Allowed aliases for the exercise table in queries embedding the completion predicate. */
export type ExerciseAlias = 'exercise' | 'ex';

/** Allowed aliases for the submission table in queries embedding the completion predicate. */
export type SubmissionAlias = 'cs' | 'submission';

/**
 * Single source of truth for whether an exercise counts as completed for a student.
 *
 * Honors the exercise's completion policy:
 *  - 'submitted' (default): any submission counts
 *  - 'passed': a graded submission must score >= pass_threshold (default 100)
 *
 * Returns a boolean SQL predicate to embed in a query where the exercise table
 * is in scope under `exerciseAlias`. Every progress/completion computation
 * (course progress, enrolled courses, content items, progression locks) must
 * go through this predicate so completion reads the same everywhere.
 */
export function isExerciseCompletedSql(exerciseAlias: ExerciseAlias, member: ExerciseCompletionMember): SQL<boolean> {
  const exercise = sql.raw(exerciseAlias);
  const memberFilter =
    'groupMemberId' in member
      ? sql`cs.submitted_by = ${member.groupMemberId}`
      : sql`EXISTS (
          SELECT 1
          FROM ${schema.groupmember} AS cgm
          WHERE cgm.id = cs.submitted_by AND cgm.profile_id = ${member.profileId}
        )`;

  return sql<boolean>`EXISTS (
    SELECT 1
    FROM ${schema.submission} AS cs
    WHERE cs.exercise_id = ${exercise}.id
      AND ${memberFilter}
      AND ${submissionMeetsCompletionPolicySql(exerciseAlias, 'cs')}
  )`;
}

/**
 * Whether one submission row satisfies its exercise's completion policy.
 *
 * Embed where both the exercise and submission tables are in scope under
 * `exerciseAlias` / `submissionAlias`. `isExerciseCompletedSql` wraps this in a
 * per-exercise EXISTS; batched queries that already join submission apply it
 * directly, so every caller reads completion through the same predicate.
 */
export function submissionMeetsCompletionPolicySql(
  exerciseAlias: ExerciseAlias,
  submissionAlias: SubmissionAlias
): SQL<boolean> {
  const exercise = sql.raw(exerciseAlias);
  const submission = sql.raw(submissionAlias);

  return sql<boolean>`(
    ${exercise}.completion_policy != 'passed'
    OR (
      ${submission}.grading_state = 'completed'
      AND (
        SELECT CASE
          WHEN COALESCE(SUM(question.points), 0) <= 0 THEN false
          ELSE ROUND((${submission}.total::numeric / SUM(question.points)::numeric) * 100)
            >= COALESCE(${exercise}.pass_threshold, 100)
        END
        FROM ${schema.question}
        WHERE question.exercise_id = ${exercise}.id
      )
    )
  )`;
}

export type ActivityAlias = 'course_activity' | 'activity';

/**
 * Single source of truth for whether an activity counts as done.
 */
export function isActivityCompletedSql(
  activityAlias: ActivityAlias | string,
  profileId: string | SQL<string>
): SQL<boolean> {
  const activity = sql.raw(activityAlias);

  return sql<boolean>`EXISTS (
    SELECT 1
    FROM ${schema.activityCompletion}
    WHERE ${schema.activityCompletion.activityId} = ${activity}.id
      AND ${schema.activityCompletion.profileId} = ${profileId}
      AND ${schema.activityCompletion.isComplete} = true
  )`;
}

export type LessonProgressionPolicy = {
  id: string;
  completionPolicy: string;
  videoWatchThreshold: number | null;
  isUnlocked: boolean | null;
};

export type ExerciseProgressionPolicy = {
  id: string;
  completionPolicy: string;
  passThreshold: number | null;
  isUnlocked: boolean | null;
};

export async function getLessonProgressionPolicies(courseId: string): Promise<LessonProgressionPolicy[]> {
  try {
    return db
      .select({
        id: schema.lesson.id,
        completionPolicy: schema.lesson.completionPolicy,
        videoWatchThreshold: schema.lesson.videoWatchThreshold,
        isUnlocked: schema.lesson.isUnlocked
      })
      .from(schema.lesson)
      .where(eq(schema.lesson.courseId, courseId));
  } catch (error) {
    console.error('getLessonProgressionPolicies error:', error);
    throw new Error(
      `Failed to get lesson progression policies: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function getExerciseProgressionPolicies(courseId: string): Promise<ExerciseProgressionPolicy[]> {
  try {
    const columns = {
      id: schema.exercise.id,
      completionPolicy: schema.exercise.completionPolicy,
      passThreshold: schema.exercise.passThreshold,
      isUnlocked: schema.exercise.isUnlocked
    };
    const [direct, legacy] = await Promise.all([
      db.select(columns).from(schema.exercise).where(eq(schema.exercise.courseId, courseId)),
      db
        .select(columns)
        .from(schema.exercise)
        .innerJoin(schema.lesson, eq(schema.exercise.lessonId, schema.lesson.id))
        .where(
          and(
            or(isNull(schema.exercise.courseId), ne(schema.exercise.courseId, courseId)),
            eq(schema.lesson.courseId, courseId)
          )
        )
    ]);

    return [...direct, ...legacy];
  } catch (error) {
    console.error('getExerciseProgressionPolicies error:', error);
    throw new Error(
      `Failed to get exercise progression policies: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function isExerciseCompletedForMember(exerciseId: string, groupMemberId: string): Promise<boolean> {
  try {
    const [row] = await db
      .select({ id: schema.exercise.id })
      .from(schema.exercise)
      .where(and(eq(schema.exercise.id, exerciseId), isExerciseCompletedSql('exercise', { groupMemberId })))
      .limit(1);

    return !!row;
  } catch (error) {
    console.error('isExerciseCompletedForMember error:', error);
    throw new Error(
      `Failed to check exercise completion status: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Returns the exercise IDs one group member has completed in a course.
 * For a whole course roster use `getBatchCompletedExerciseIdsForMembers` instead.
 *
 * Split into a direct and a legacy-lesson-linked leg instead of one
 * `exercise.course_id = $1 OR lesson.course_id = $1` over a left join, for the same reason as
 * `getCompletedExerciseIdsForProfile` below.
 */
export async function getCompletedExerciseIdsForMember(courseId: string, groupMemberId: string): Promise<Set<string>> {
  try {
    const completed = isExerciseCompletedSql('exercise', { groupMemberId });
    const [direct, legacy] = await Promise.all([
      db
        .select({ id: schema.exercise.id })
        .from(schema.exercise)
        .where(and(eq(schema.exercise.courseId, courseId), completed)),
      db
        .select({ id: schema.exercise.id })
        .from(schema.exercise)
        .innerJoin(schema.lesson, eq(schema.exercise.lessonId, schema.lesson.id))
        .where(
          and(
            or(isNull(schema.exercise.courseId), ne(schema.exercise.courseId, courseId)),
            eq(schema.lesson.courseId, courseId),
            completed
          )
        )
    ]);

    return new Set([...direct, ...legacy].map((row) => row.id));
  } catch (error) {
    console.error('getCompletedExerciseIdsForMember error:', error);
    throw new Error(`Failed to get completed exercises: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export type ActivityProgressionPolicy = {
  id: string;
  isUnlocked: boolean | null;
};

export async function getActivityProgressionPolicies(courseId: string): Promise<ActivityProgressionPolicy[]> {
  try {
    return db
      .select({
        id: schema.courseActivity.id,
        isUnlocked: schema.courseActivity.isUnlocked
      })
      .from(schema.courseActivity)
      .where(eq(schema.courseActivity.courseId, courseId));
  } catch (error) {
    console.error('getActivityProgressionPolicies error:', error);
    throw new Error(
      `Failed to get activity progression policies: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function getCompletedActivityIdsForProfile(courseId: string, profileId: string): Promise<Set<string>> {
  try {
    const rows = await db
      .select({ id: schema.courseActivity.id })
      .from(schema.courseActivity)
      .where(and(eq(schema.courseActivity.courseId, courseId), isActivityCompletedSql('course_activity', profileId)));

    return new Set(rows.map((row) => row.id));
  } catch (error) {
    console.error('getCompletedActivityIdsForProfile error:', error);
    throw new Error(`Failed to get completed activities: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Returns the exercise IDs one profile has completed in a course, directly by profile id (no
 * group member lookup). Split into a direct and a legacy-lesson-linked leg instead of one
 * `exercise.course_id = $1 OR lesson.course_id = $1` over a left join, for the same reason as
 * `getCourseContentStructure`'s exercise union: that `OR` blocks index use on both sides, and this
 * runs on every content-access check, uncached.
 */
export async function getCompletedExerciseIdsForProfile(
  courseId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<Set<string>> {
  try {
    const completed = isExerciseCompletedSql('exercise', { profileId });
    const [direct, legacy] = await Promise.all([
      dbClient
        .select({ id: schema.exercise.id })
        .from(schema.exercise)
        .where(and(eq(schema.exercise.courseId, courseId), completed)),
      dbClient
        .select({ id: schema.exercise.id })
        .from(schema.exercise)
        .innerJoin(schema.lesson, eq(schema.exercise.lessonId, schema.lesson.id))
        .where(
          and(
            or(isNull(schema.exercise.courseId), ne(schema.exercise.courseId, courseId)),
            eq(schema.lesson.courseId, courseId),
            completed
          )
        )
    ]);

    return new Set([...direct, ...legacy].map((row) => row.id));
  } catch (error) {
    console.error('getCompletedExerciseIdsForProfile error:', error);
    throw new Error(`Failed to get completed exercises: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Lesson IDs one enrollment has completed in a course, with the profile's rows written before progress had an enrollment. */
export async function getCompletedLessonIdsForMember(
  courseId: string,
  member: { groupMemberId: string; profileId: string },
  dbClient: DbOrTxClient = db
): Promise<Set<string>> {
  try {
    const rows = await dbClient
      .select({ lessonId: schema.lessonCompletion.lessonId })
      .from(schema.lessonCompletion)
      .innerJoin(schema.lesson, eq(schema.lessonCompletion.lessonId, schema.lesson.id))
      .where(
        and(
          eq(schema.lesson.courseId, courseId),
          or(
            eq(schema.lessonCompletion.groupMemberId, member.groupMemberId),
            and(isNull(schema.lessonCompletion.groupMemberId), eq(schema.lessonCompletion.profileId, member.profileId))
          ),
          eq(schema.lessonCompletion.isComplete, true)
        )
      );

    return new Set(rows.map((row) => row.lessonId).filter((id): id is string => !!id));
  } catch (error) {
    console.error('getCompletedLessonIdsForMember error:', error);
    throw new Error(`Failed to get completed lessons: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getCompletedLessonIdsForProfile(
  courseId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<Set<string>> {
  try {
    const rows = await dbClient
      .select({ lessonId: schema.lessonCompletion.lessonId })
      .from(schema.lessonCompletion)
      .innerJoin(schema.lesson, eq(schema.lessonCompletion.lessonId, schema.lesson.id))
      .where(
        and(
          eq(schema.lesson.courseId, courseId),
          eq(schema.lessonCompletion.profileId, profileId),
          eq(schema.lessonCompletion.isComplete, true)
        )
      );

    return new Set(rows.map((row) => row.lessonId).filter((id): id is string => !!id));
  } catch (error) {
    console.error('getCompletedLessonIdsForProfile error:', error);
    throw new Error(`Failed to get completed lessons: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

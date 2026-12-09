import * as schema from '@db/schema';

import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';

export type TCohortCourseOverride = typeof schema.cohortCourseItemOverride.$inferSelect;
export type TNewCohortCourseOverride = typeof schema.cohortCourseItemOverride.$inferInsert;

/** Lessons and exercises of a course with their base schedule values, in section and item order. */
export async function listCourseScheduleItems(courseId: string, dbClient: DbOrTxClient = db) {
  try {
    const [lessons, exercises] = await Promise.all([
      dbClient
        .select({
          id: schema.lesson.id,
          title: schema.lesson.title,
          sectionId: schema.lesson.sectionId,
          order: schema.lesson.order,
          lessonAt: schema.lesson.lessonAt,
          callUrl: schema.lesson.callUrl,
          recordingUrl: schema.lesson.recordingUrl,
          sessionDurationMinutes: schema.lesson.sessionDurationMinutes,
          isUnlocked: schema.lesson.isUnlocked
        })
        .from(schema.lesson)
        .where(eq(schema.lesson.courseId, courseId))
        .orderBy(asc(schema.lesson.order)),
      dbClient
        .select({
          id: schema.exercise.id,
          title: schema.exercise.title,
          sectionId: schema.exercise.sectionId,
          order: schema.exercise.order,
          dueBy: schema.exercise.dueBy,
          isUnlocked: schema.exercise.isUnlocked
        })
        .from(schema.exercise)
        .where(eq(schema.exercise.courseId, courseId))
        .orderBy(asc(schema.exercise.order))
    ]);

    return { lessons, exercises };
  } catch (error) {
    console.error('listCourseScheduleItems error:', error);
    throw new Error(
      `Failed to list course schedule items: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function listCohortCourseOverrides(
  cohortCourseId: string,
  dbClient: DbOrTxClient = db
): Promise<TCohortCourseOverride[]> {
  try {
    return await dbClient
      .select()
      .from(schema.cohortCourseItemOverride)
      .where(eq(schema.cohortCourseItemOverride.cohortCourseId, cohortCourseId));
  } catch (error) {
    console.error('listCohortCourseOverrides error:', error);
    throw new Error(`Failed to list cohort schedule: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Inserts or replaces the override of one lesson or exercise on a cohort link. */
export async function upsertCohortCourseOverride(
  row: TNewCohortCourseOverride,
  dbClient: DbOrTxClient = db
): Promise<TCohortCourseOverride> {
  try {
    const target = row.lessonId
      ? {
          target: [schema.cohortCourseItemOverride.cohortCourseId, schema.cohortCourseItemOverride.lessonId],
          targetWhere: isNotNull(schema.cohortCourseItemOverride.lessonId)
        }
      : {
          target: [schema.cohortCourseItemOverride.cohortCourseId, schema.cohortCourseItemOverride.exerciseId],
          targetWhere: isNotNull(schema.cohortCourseItemOverride.exerciseId)
        };
    const { id: _id, cohortCourseId: _cohortCourseId, lessonId: _lessonId, exerciseId: _exerciseId, ...values } = row;

    const [saved] = await dbClient
      .insert(schema.cohortCourseItemOverride)
      .values(row)
      .onConflictDoUpdate({ ...target, set: { ...values, updatedAt: sql`now()` } })
      .returning();
    if (!saved) throw new Error('Override upsert returned no row');

    return saved;
  } catch (error) {
    console.error('upsertCohortCourseOverride error:', error);
    throw new Error(`Failed to save cohort schedule: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function deleteCohortCourseOverrides(
  cohortCourseId: string,
  target: { lessonIds?: string[]; exerciseIds?: string[] },
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    const lessonIds = target.lessonIds ?? [];
    const exerciseIds = target.exerciseIds ?? [];

    if (lessonIds.length > 0) {
      await dbClient
        .delete(schema.cohortCourseItemOverride)
        .where(
          and(
            eq(schema.cohortCourseItemOverride.cohortCourseId, cohortCourseId),
            inArray(schema.cohortCourseItemOverride.lessonId, lessonIds)
          )
        );
    }

    if (exerciseIds.length > 0) {
      await dbClient
        .delete(schema.cohortCourseItemOverride)
        .where(
          and(
            eq(schema.cohortCourseItemOverride.cohortCourseId, cohortCourseId),
            inArray(schema.cohortCourseItemOverride.exerciseId, exerciseIds)
          )
        );
    }
  } catch (error) {
    console.error('deleteCohortCourseOverrides error:', error);
    throw new Error(`Failed to clear cohort schedule: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Replaces every override of a cohort link with `rows`. */
export async function replaceCohortCourseOverrides(
  cohortCourseId: string,
  rows: TNewCohortCourseOverride[],
  dbClient: DbOrTxClient = db
): Promise<number> {
  try {
    await dbClient
      .delete(schema.cohortCourseItemOverride)
      .where(eq(schema.cohortCourseItemOverride.cohortCourseId, cohortCourseId));

    if (rows.length === 0) return 0;

    const inserted = await dbClient
      .insert(schema.cohortCourseItemOverride)
      .values(rows)
      .returning({ id: schema.cohortCourseItemOverride.id });

    return inserted.length;
  } catch (error) {
    console.error('replaceCohortCourseOverrides error:', error);
    throw new Error(`Failed to copy cohort schedule: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export type TCohortLessonSession = {
  groupId: string;
  cohortCourseId: string;
  lessonAt: string | null;
  callUrl: string | null;
  clearedFields: string[];
};

/** Each cohort's own session time and call link for a lesson, for cohorts that set or clear either. */
export async function listCohortLessonSessions(
  lessonId: string,
  dbClient: DbOrTxClient = db
): Promise<TCohortLessonSession[]> {
  try {
    const rows = await dbClient
      .select({
        groupId: schema.cohortCourse.groupId,
        cohortCourseId: schema.cohortCourse.id,
        lessonAt: schema.cohortCourseItemOverride.lessonAt,
        callUrl: schema.cohortCourseItemOverride.callUrl,
        clearedFields: schema.cohortCourseItemOverride.clearedFields
      })
      .from(schema.cohortCourseItemOverride)
      .innerJoin(schema.cohortCourse, eq(schema.cohortCourse.id, schema.cohortCourseItemOverride.cohortCourseId))
      .where(
        and(
          eq(schema.cohortCourseItemOverride.lessonId, lessonId),
          sql`(
            ${schema.cohortCourseItemOverride.lessonAt} is not null
            or ${schema.cohortCourseItemOverride.callUrl} is not null
            or ${schema.cohortCourseItemOverride.clearedFields} && array['lessonAt', 'callUrl']::text[]
          )`
        )
      );

    return rows.flatMap((row) => (row.groupId ? [{ ...row, groupId: row.groupId }] : []));
  } catch (error) {
    console.error('listCohortLessonSessions error:', error);
    throw new Error(`Failed to list cohort sessions: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** The override of one lesson or exercise on a cohort link, or null when the cohort uses the course's values. */
export async function getCohortCourseItemOverride(
  cohortCourseId: string,
  item: { lessonId: string } | { exerciseId: string },
  dbClient: DbOrTxClient = db
): Promise<TCohortCourseOverride | null> {
  try {
    const itemFilter =
      'lessonId' in item
        ? eq(schema.cohortCourseItemOverride.lessonId, item.lessonId)
        : eq(schema.cohortCourseItemOverride.exerciseId, item.exerciseId);

    const [row] = await dbClient
      .select()
      .from(schema.cohortCourseItemOverride)
      .where(and(eq(schema.cohortCourseItemOverride.cohortCourseId, cohortCourseId), itemFilter))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getCohortCourseItemOverride error:', error);
    throw new Error(`Failed to load cohort schedule: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

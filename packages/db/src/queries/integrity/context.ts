import * as schema from '@db/schema';

import { and, asc, eq, gt, sql } from '@db/drizzle';
import { db, type DbOrTxClient } from '@db/drizzle';
import type { AnswerData } from '@cio/question-types';

export type TIntegritySubmissionContext = {
  submissionId: string;
  courseId: string;
  exerciseId: string;
  orgId: string;
  studentProfileId: string | null;
  exercise: {
    title: string;
    description: string | null;
  };
  questions: Array<{ id: number; title: string; questionTypeId: number }>;
  answers: Array<{ questionId: number; answerData: AnswerData | null }>;
};

/**
 * Loads what an integrity check needs about one submission: its organization, student, exercise text,
 * questions and answers. Returns null when the submission or its course no longer exists.
 */
export async function getIntegritySubmissionContext(
  submissionId: string,
  dbClient: DbOrTxClient = db
): Promise<TIntegritySubmissionContext | null> {
  try {
    const [row] = await dbClient
      .select({
        submissionId: schema.submission.id,
        courseId: schema.submission.courseId,
        exerciseId: schema.submission.exerciseId,
        orgId: schema.group.organizationId,
        studentProfileId: schema.groupmember.profileId,
        exerciseTitle: schema.exercise.title,
        exerciseDescription: schema.exercise.description
      })
      .from(schema.submission)
      .innerJoin(schema.exercise, eq(schema.exercise.id, schema.submission.exerciseId))
      .innerJoin(schema.course, eq(schema.course.id, schema.submission.courseId))
      .innerJoin(schema.group, eq(schema.group.id, schema.course.groupId))
      .leftJoin(schema.groupmember, eq(schema.groupmember.id, schema.submission.submittedBy))
      .where(eq(schema.submission.id, submissionId))
      .limit(1);

    if (!row || !row.courseId || !row.orgId) return null;

    const [questions, answers] = await Promise.all([
      dbClient
        .select({
          id: schema.question.id,
          title: schema.question.title,
          questionTypeId: schema.question.questionTypeId
        })
        .from(schema.question)
        .where(eq(schema.question.exerciseId, row.exerciseId))
        .orderBy(asc(schema.question.order), asc(schema.question.id)),
      dbClient
        .select({ questionId: schema.questionAnswer.questionId, answerData: schema.questionAnswer.answerData })
        .from(schema.questionAnswer)
        .where(eq(schema.questionAnswer.submissionId, submissionId))
    ]);

    return {
      submissionId: row.submissionId,
      courseId: row.courseId,
      exerciseId: row.exerciseId,
      orgId: row.orgId,
      studentProfileId: row.studentProfileId,
      exercise: { title: row.exerciseTitle, description: row.exerciseDescription },
      questions,
      answers
    };
  } catch (error) {
    console.error('getIntegritySubmissionContext error:', error);
    throw new Error('Failed to load integrity submission context');
  }
}

/**
 * Resolves the first exercise of an assignment's lineage, so every run of the same assignment shares one
 * corpus key. Follows `exercise.source_id` (courses created from a template) and stops at the first
 * exercise with a recorded clone lineage.
 */
export async function getExerciseLineageRootId(exerciseId: string, dbClient: DbOrTxClient = db): Promise<string> {
  try {
    const result = await dbClient.execute(sql`
      WITH RECURSIVE chain AS (
        SELECT id, source_id, 0 AS depth FROM exercise WHERE id = ${exerciseId}
        UNION ALL
        SELECT e.id, e.source_id, c.depth + 1
        FROM exercise e
        JOIN chain c ON c.source_id = e.id
        WHERE c.depth < 50
      )
      SELECT COALESCE(
        (
          SELECT l.root_exercise_id::text
          FROM chain c
          JOIN integrity_exercise_lineage l ON l.exercise_id = c.id
          ORDER BY c.depth
          LIMIT 1
        ),
        (SELECT id::text FROM chain ORDER BY depth DESC LIMIT 1)
      ) AS "id"
    `);
    const rows = result.map((entry) => entry as unknown as { id: string | null });

    return rows[0]?.id ?? exerciseId;
  } catch (error) {
    console.error('getExerciseLineageRootId error:', error);
    throw new Error('Failed to resolve exercise lineage');
  }
}

/**
 * Records that each copied exercise continues the lineage of the exercise it was copied from, so a
 * cloned course compares new submissions with earlier runs of the same assignment.
 */
export async function linkIntegrityExerciseCopies(
  copies: Array<{ sourceExerciseId: string; exerciseId: string }>,
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    for (const copy of copies) {
      const rootExerciseId = await getExerciseLineageRootId(copy.sourceExerciseId, dbClient);

      await dbClient
        .insert(schema.integrityExerciseLineage)
        .values({ exerciseId: copy.exerciseId, rootExerciseId })
        .onConflictDoNothing();
    }
  } catch (error) {
    console.error('linkIntegrityExerciseCopies error:', error);
    throw new Error('Failed to record exercise lineage');
  }
}

export type TIntegrityExerciseContext = {
  exerciseId: string;
  courseId: string;
  orgId: string;
  dueBy: string | null;
};

export async function getIntegrityExerciseContext(
  exerciseId: string,
  dbClient: DbOrTxClient = db
): Promise<TIntegrityExerciseContext | null> {
  try {
    const [row] = await dbClient
      .select({
        exerciseId: schema.exercise.id,
        courseId: schema.exercise.courseId,
        orgId: schema.group.organizationId,
        dueBy: schema.exercise.dueBy
      })
      .from(schema.exercise)
      .innerJoin(schema.course, eq(schema.course.id, schema.exercise.courseId))
      .innerJoin(schema.group, eq(schema.group.id, schema.course.groupId))
      .where(eq(schema.exercise.id, exerciseId))
      .limit(1);

    if (!row || !row.courseId || !row.orgId) return null;

    return { exerciseId: row.exerciseId, courseId: row.courseId, orgId: row.orgId, dueBy: row.dueBy };
  } catch (error) {
    console.error('getIntegrityExerciseContext error:', error);
    throw new Error('Failed to load integrity exercise context');
  }
}

/**
 * One page of an exercise's submission ids in id order, starting after `afterId`.
 */
export async function listSubmissionIdsForExercise(
  exerciseId: string,
  limit: number,
  afterId: string | null = null,
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  try {
    const afterCondition = afterId ? gt(schema.submission.id, afterId) : undefined;
    const rows = await dbClient
      .select({ id: schema.submission.id })
      .from(schema.submission)
      .where(and(eq(schema.submission.exerciseId, exerciseId), afterCondition))
      .orderBy(asc(schema.submission.id))
      .limit(limit);

    return rows.map((row) => row.id);
  } catch (error) {
    console.error('listSubmissionIdsForExercise error:', error);
    throw new Error('Failed to list exercise submissions');
  }
}

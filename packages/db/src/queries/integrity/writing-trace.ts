import * as schema from '@db/schema';

import { and, asc, eq, inArray } from '@db/drizzle';
import { db, type DbOrTxClient } from '@db/drizzle';
import type { TIntegrityWritingTrace, TNewIntegrityWritingTrace, TQuestionAnswer } from '@db/types';

/**
 * Stores writing traces, one per answer. A trace already stored for an answer is kept.
 */
export async function insertIntegrityWritingTraces(
  traces: TNewIntegrityWritingTrace[],
  dbClient: DbOrTxClient = db
): Promise<number> {
  if (traces.length === 0) return 0;

  try {
    const rows = await dbClient
      .insert(schema.integrityWritingTrace)
      .values(traces)
      .onConflictDoNothing({ target: schema.integrityWritingTrace.questionAnswerId })
      .returning({ id: schema.integrityWritingTrace.id });

    return rows.length;
  } catch (error) {
    console.error('insertIntegrityWritingTraces error:', error);
    throw new Error('Failed to store writing traces');
  }
}

export async function listIntegrityWritingTracesBySubmission(
  orgId: string,
  submissionId: string,
  dbClient: DbOrTxClient = db
): Promise<TIntegrityWritingTrace[]> {
  try {
    return await dbClient
      .select()
      .from(schema.integrityWritingTrace)
      .where(
        and(eq(schema.integrityWritingTrace.orgId, orgId), eq(schema.integrityWritingTrace.submissionId, submissionId))
      )
      .orderBy(asc(schema.integrityWritingTrace.questionId));
  } catch (error) {
    console.error('listIntegrityWritingTracesBySubmission error:', error);
    throw new Error('Failed to list writing traces');
  }
}

export type TSubmissionAnswerRef = {
  questionAnswerId: number;
  questionId: number;
  answerData: TQuestionAnswer['answerData'];
};

/**
 * The answers of a submission for the given questions, with their stored answer data.
 */
export async function listSubmissionAnswerRefs(
  submissionId: string,
  questionIds: number[],
  dbClient: DbOrTxClient = db
): Promise<TSubmissionAnswerRef[]> {
  if (questionIds.length === 0) return [];

  try {
    return await dbClient
      .select({
        questionAnswerId: schema.questionAnswer.id,
        questionId: schema.questionAnswer.questionId,
        answerData: schema.questionAnswer.answerData
      })
      .from(schema.questionAnswer)
      .where(
        and(
          eq(schema.questionAnswer.submissionId, submissionId),
          inArray(schema.questionAnswer.questionId, questionIds)
        )
      );
  } catch (error) {
    console.error('listSubmissionAnswerRefs error:', error);
    throw new Error('Failed to list submission answers');
  }
}

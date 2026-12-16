import * as schema from '@db/schema';

import { and, asc, desc, eq, inArray, isNull, lt, ne, notInArray, sql } from '@db/drizzle';
import { db, type DbOrTxClient } from '@db/drizzle';
import type { TIntegrityCheck, TNewIntegrityCheck, TNewIntegrityMatch } from '@db/types';

export type TQueueIntegrityCheckInput = Pick<
  TNewIntegrityCheck,
  'orgId' | 'courseId' | 'exerciseId' | 'submissionId' | 'trigger' | 'requestedBy'
>;

/**
 * Creates the submission's check, or resets an existing one to `queued` for a new run. Review state and
 * the previous result are kept until the new run completes. With `onlyWhenIdle`, a check that is already
 * queued or processing is left alone and null is returned.
 */
export async function queueIntegrityCheck(
  input: TQueueIntegrityCheckInput,
  options: { onlyWhenIdle?: boolean } = {},
  dbClient: DbOrTxClient = db
): Promise<TIntegrityCheck | null> {
  try {
    const now = new Date().toISOString();
    const idleOnly = options.onlyWhenIdle
      ? notInArray(schema.integrityCheck.status, ['queued', 'processing'])
      : undefined;
    const [row] = await dbClient
      .insert(schema.integrityCheck)
      .values({ ...input, status: 'queued', queuedAt: now, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: schema.integrityCheck.submissionId,
        set: {
          status: 'queued',
          trigger: input.trigger,
          requestedBy: input.requestedBy ?? null,
          skipReason: null,
          errorCode: null,
          runId: null,
          queuedAt: now,
          updatedAt: now
        },
        setWhere: idleOnly
      })
      .returning();

    return row ?? null;
  } catch (error) {
    console.error('queueIntegrityCheck error:', error);
    throw new Error('Failed to queue integrity check');
  }
}

export async function getIntegrityCheckById(
  checkId: string,
  dbClient: DbOrTxClient = db
): Promise<TIntegrityCheck | null> {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.integrityCheck)
      .where(eq(schema.integrityCheck.id, checkId))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getIntegrityCheckById error:', error);
    throw new Error('Failed to get integrity check');
  }
}

export async function getIntegrityCheckBySubmissionId(
  submissionId: string,
  dbClient: DbOrTxClient = db
): Promise<TIntegrityCheck | null> {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.integrityCheck)
      .where(eq(schema.integrityCheck.submissionId, submissionId))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getIntegrityCheckBySubmissionId error:', error);
    throw new Error('Failed to get integrity check');
  }
}

export type TIntegrityDispatchWeb = Pick<TNewIntegrityCheck, 'webStatus' | 'webMaxQueries'>;

/**
 * Claims a queued check for run `runId`. Returns false, writing nothing, when the check is no longer
 * queued or another dispatch already claimed it.
 */
export async function markIntegrityCheckDispatched(
  checkId: string,
  runId: string,
  web: TIntegrityDispatchWeb = {},
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  try {
    const now = new Date().toISOString();
    const rows = await dbClient
      .update(schema.integrityCheck)
      .set({
        status: 'processing',
        runId,
        startedAt: now,
        errorCode: null,
        webStatus: web.webStatus ?? null,
        webMaxQueries: web.webMaxQueries ?? null,
        webQueries: 0,
        updatedAt: now
      })
      .where(
        and(
          eq(schema.integrityCheck.id, checkId),
          eq(schema.integrityCheck.status, 'queued'),
          isNull(schema.integrityCheck.runId)
        )
      )
      .returning({ id: schema.integrityCheck.id });

    return rows.length > 0;
  } catch (error) {
    console.error('markIntegrityCheckDispatched error:', error);
    throw new Error('Failed to mark integrity check dispatched');
  }
}

/**
 * Marks a queued, unclaimed check skipped. Returns false when the check has moved on.
 */
export async function markIntegrityCheckSkipped(
  checkId: string,
  skipReason: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  try {
    const now = new Date().toISOString();
    const rows = await dbClient
      .update(schema.integrityCheck)
      .set({ status: 'skipped', skipReason, completedAt: now, updatedAt: now })
      .where(
        and(
          eq(schema.integrityCheck.id, checkId),
          eq(schema.integrityCheck.status, 'queued'),
          isNull(schema.integrityCheck.runId)
        )
      )
      .returning({ id: schema.integrityCheck.id });

    return rows.length > 0;
  } catch (error) {
    console.error('markIntegrityCheckSkipped error:', error);
    throw new Error('Failed to mark integrity check skipped');
  }
}

/**
 * Marks a check failed, only while it is in the state the caller owns: processing run `runId`, or queued
 * and unclaimed when `runId` is null. Returns false when a newer run has taken the check over.
 */
export async function markIntegrityCheckFailed(
  checkId: string,
  errorCode: string,
  runId: string | null,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  try {
    const now = new Date().toISOString();
    const ownership = runId
      ? and(eq(schema.integrityCheck.status, 'processing'), eq(schema.integrityCheck.runId, runId))
      : and(eq(schema.integrityCheck.status, 'queued'), isNull(schema.integrityCheck.runId));
    const rows = await dbClient
      .update(schema.integrityCheck)
      .set({ status: 'failed', errorCode, completedAt: now, updatedAt: now })
      .where(and(eq(schema.integrityCheck.id, checkId), ownership))
      .returning({ id: schema.integrityCheck.id });

    return rows.length > 0;
  } catch (error) {
    console.error('markIntegrityCheckFailed error:', error);
    throw new Error('Failed to mark integrity check failed');
  }
}

export type TIntegrityRunResult = Pick<
  TNewIntegrityCheck,
  'status' | 'errorCode' | 'similarityPercent' | 'flags' | 'documentResults' | 'engineVersion'
> &
  Partial<Pick<TNewIntegrityCheck, 'paraphrasePercent' | 'webStatus' | 'webQueries'>> & { addedCostUnits?: number };

/**
 * Stores the result of run `runId` once and returns the updated check. Returns null, writing nothing, when
 * the check has since been re-queued for a newer run or this run's result was already stored.
 */
export async function completeIntegrityCheckRun(
  checkId: string,
  orgId: string,
  runId: string,
  result: TIntegrityRunResult,
  dbClient: DbOrTxClient = db
): Promise<TIntegrityCheck | null> {
  try {
    const now = new Date().toISOString();
    const { addedCostUnits = 0, ...values } = result;
    const [row] = await dbClient
      .update(schema.integrityCheck)
      .set({
        ...values,
        costUnits: sql`${schema.integrityCheck.costUnits} + ${addedCostUnits}`,
        completedAt: now,
        updatedAt: now
      })
      .where(
        and(
          eq(schema.integrityCheck.id, checkId),
          eq(schema.integrityCheck.orgId, orgId),
          eq(schema.integrityCheck.runId, runId),
          eq(schema.integrityCheck.status, 'processing')
        )
      )
      .returning();

    return row ?? null;
  } catch (error) {
    console.error('completeIntegrityCheckRun error:', error);
    throw new Error('Failed to complete integrity check run');
  }
}

export async function replaceIntegrityMatches(
  checkId: string,
  matches: Omit<TNewIntegrityMatch, 'checkId'>[],
  dbClient: DbOrTxClient = db
): Promise<void> {
  try {
    await dbClient.delete(schema.integrityMatch).where(eq(schema.integrityMatch.checkId, checkId));

    if (matches.length === 0) return;

    await dbClient.insert(schema.integrityMatch).values(matches.map((match) => ({ ...match, checkId })));
  } catch (error) {
    console.error('replaceIntegrityMatches error:', error);
    throw new Error('Failed to replace integrity matches');
  }
}

export async function listIntegrityMatchesByCheck(checkId: string, dbClient: DbOrTxClient = db) {
  try {
    return await dbClient
      .select()
      .from(schema.integrityMatch)
      .where(eq(schema.integrityMatch.checkId, checkId))
      .orderBy(desc(schema.integrityMatch.matchedWords));
  } catch (error) {
    console.error('listIntegrityMatchesByCheck error:', error);
    throw new Error('Failed to list integrity matches');
  }
}

export async function getIntegrityMatch(checkId: string, matchId: string, dbClient: DbOrTxClient = db) {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.integrityMatch)
      .where(and(eq(schema.integrityMatch.checkId, checkId), eq(schema.integrityMatch.id, matchId)))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getIntegrityMatch error:', error);
    throw new Error('Failed to get integrity match');
  }
}

export async function updateIntegrityCheckReview(
  checkId: string,
  review: { reviewStatus: string; reviewNote: string | null; reviewedBy: string },
  dbClient: DbOrTxClient = db
): Promise<TIntegrityCheck | null> {
  try {
    const now = new Date().toISOString();
    const [row] = await dbClient
      .update(schema.integrityCheck)
      .set({ ...review, reviewedAt: now, updatedAt: now })
      .where(eq(schema.integrityCheck.id, checkId))
      .returning();

    return row ?? null;
  } catch (error) {
    console.error('updateIntegrityCheckReview error:', error);
    throw new Error('Failed to update integrity review');
  }
}

/**
 * Completed checks of the submissions that own `documentIds`, other than `excludeCheckId`.
 */
export async function listCompletedChecksOwningDocuments(
  orgId: string,
  documentIds: string[],
  excludeCheckId: string,
  dbClient: DbOrTxClient = db
): Promise<TIntegrityCheck[]> {
  if (documentIds.length === 0) return [];

  try {
    return await dbClient
      .selectDistinct({ check: schema.integrityCheck })
      .from(schema.integrityCheck)
      .innerJoin(
        schema.integrityDocument,
        eq(schema.integrityDocument.submissionId, schema.integrityCheck.submissionId)
      )
      .where(
        and(
          eq(schema.integrityCheck.orgId, orgId),
          eq(schema.integrityCheck.status, 'completed'),
          ne(schema.integrityCheck.id, excludeCheckId),
          inArray(schema.integrityDocument.id, documentIds)
        )
      )
      .then((rows) => rows.map((row) => row.check));
  } catch (error) {
    console.error('listCompletedChecksOwningDocuments error:', error);
    throw new Error('Failed to list checks owning documents');
  }
}

export type TIntegrityExerciseCheckRow = {
  submissionId: string;
  submittedAt: string | null;
  studentProfileId: string | null;
  studentName: string | null;
  checkId: string | null;
  status: string | null;
  trigger: string | null;
  similarityPercent: number | null;
  paraphrasePercent: number | null;
  flags: TIntegrityCheck['flags'];
  reviewStatus: string | null;
  completedAt: string | null;
};

/**
 * Every submission of the exercise with its check, if any.
 */
export async function listIntegrityChecksForExercise(
  exerciseId: string,
  dbClient: DbOrTxClient = db
): Promise<TIntegrityExerciseCheckRow[]> {
  try {
    return await dbClient
      .select({
        submissionId: schema.submission.id,
        submittedAt: schema.submission.createdAt,
        studentProfileId: schema.profile.id,
        studentName: schema.profile.fullname,
        checkId: schema.integrityCheck.id,
        status: schema.integrityCheck.status,
        trigger: schema.integrityCheck.trigger,
        similarityPercent: schema.integrityCheck.similarityPercent,
        paraphrasePercent: schema.integrityCheck.paraphrasePercent,
        flags: schema.integrityCheck.flags,
        reviewStatus: schema.integrityCheck.reviewStatus,
        completedAt: schema.integrityCheck.completedAt
      })
      .from(schema.submission)
      .leftJoin(schema.integrityCheck, eq(schema.integrityCheck.submissionId, schema.submission.id))
      .leftJoin(schema.groupmember, eq(schema.groupmember.id, schema.submission.submittedBy))
      .leftJoin(schema.profile, eq(schema.profile.id, schema.groupmember.profileId))
      .where(eq(schema.submission.exerciseId, exerciseId))
      .orderBy(desc(schema.submission.createdAt));
  } catch (error) {
    console.error('listIntegrityChecksForExercise error:', error);
    throw new Error('Failed to list integrity checks for exercise');
  }
}

export type TIntegrityCheckSummaryRow = Pick<
  TIntegrityCheck,
  | 'id'
  | 'submissionId'
  | 'status'
  | 'similarityPercent'
  | 'paraphrasePercent'
  | 'flags'
  | 'reviewStatus'
  | 'completedAt'
>;

export async function listIntegrityCheckSummariesBySubmissionIds(
  submissionIds: string[],
  dbClient: DbOrTxClient = db
): Promise<TIntegrityCheckSummaryRow[]> {
  if (submissionIds.length === 0) return [];

  try {
    return await dbClient
      .select({
        id: schema.integrityCheck.id,
        submissionId: schema.integrityCheck.submissionId,
        status: schema.integrityCheck.status,
        similarityPercent: schema.integrityCheck.similarityPercent,
        paraphrasePercent: schema.integrityCheck.paraphrasePercent,
        flags: schema.integrityCheck.flags,
        reviewStatus: schema.integrityCheck.reviewStatus,
        completedAt: schema.integrityCheck.completedAt
      })
      .from(schema.integrityCheck)
      .where(inArray(schema.integrityCheck.submissionId, submissionIds));
  } catch (error) {
    console.error('listIntegrityCheckSummariesBySubmissionIds error:', error);
    throw new Error('Failed to list integrity check summaries');
  }
}

/**
 * Fails checks still `processing` since before `cutoffIso` (the engine never called back) and returns them.
 */
export async function failStaleIntegrityChecks(
  cutoffIso: string,
  dbClient: DbOrTxClient = db
): Promise<Array<{ id: string }>> {
  try {
    const now = new Date().toISOString();

    return await dbClient
      .update(schema.integrityCheck)
      .set({ status: 'failed', errorCode: 'engine_timeout', completedAt: now, updatedAt: now })
      .where(and(eq(schema.integrityCheck.status, 'processing'), lt(schema.integrityCheck.startedAt, cutoffIso)))
      .returning({ id: schema.integrityCheck.id });
  } catch (error) {
    console.error('failStaleIntegrityChecks error:', error);
    throw new Error('Failed to fail stale integrity checks');
  }
}

/**
 * Checks still `queued` since before `cutoffIso`, oldest first. A check whose dispatch job was never
 * enqueued stays here until it is enqueued again.
 */
export async function listStaleQueuedIntegrityChecks(
  cutoffIso: string,
  limit: number,
  dbClient: DbOrTxClient = db
): Promise<Array<{ id: string; orgId: string }>> {
  try {
    return await dbClient
      .select({ id: schema.integrityCheck.id, orgId: schema.integrityCheck.orgId })
      .from(schema.integrityCheck)
      .where(and(eq(schema.integrityCheck.status, 'queued'), lt(schema.integrityCheck.queuedAt, cutoffIso)))
      .orderBy(asc(schema.integrityCheck.queuedAt))
      .limit(limit);
  } catch (error) {
    console.error('listStaleQueuedIntegrityChecks error:', error);
    throw new Error('Failed to list stale queued integrity checks');
  }
}

/**
 * Puts a check whose run `runId` could not be handed to the engine back to `queued` so the next attempt
 * dispatches it. Returns false, writing nothing, when the run is no longer processing, for example because
 * its callback already stored the result.
 */
export async function requeueIntegrityCheckRun(
  checkId: string,
  runId: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  try {
    const rows = await dbClient
      .update(schema.integrityCheck)
      .set({ status: 'queued', runId: null, updatedAt: new Date().toISOString() })
      .where(
        and(
          eq(schema.integrityCheck.id, checkId),
          eq(schema.integrityCheck.runId, runId),
          eq(schema.integrityCheck.status, 'processing')
        )
      )
      .returning({ id: schema.integrityCheck.id });

    return rows.length > 0;
  } catch (error) {
    console.error('requeueIntegrityCheckRun error:', error);
    throw new Error('Failed to requeue integrity check');
  }
}

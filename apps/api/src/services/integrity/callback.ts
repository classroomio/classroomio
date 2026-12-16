import { db } from '@cio/db/drizzle';
import {
  completeIntegrityCheckRun,
  filterIntegrityDocumentIdsInOrg,
  getIntegrityCheckById,
  listCompletedChecksOwningDocuments,
  listIntegrityDocumentsBySubmission,
  replaceIntegrityMatches
} from '@cio/db/queries/integrity';
import { getSubmissionById } from '@cio/db/queries/submission';
import type { TIntegrityCheck, TNewIntegrityMatch } from '@cio/db/types';
import type {
  TIntegrityDocumentResult,
  TIntegrityEngineCallback,
  TIntegrityFlags,
  TIntegritySpan
} from '@cio/utils/validation/integrity';
import { enqueueIntegrityEngineDocumentDelete } from '@cio/jobs';
import { emitCourseWebhookEvent } from '@cio/core/services/webhook/emit';
import { countIntegrityFlags } from '@cio/core/services/integrity/flags';
import { isAutomaticIntegrityCheckOn, queueSubmissionIntegrityCheck } from '@cio/core/services/integrity/queue';

import { AppError, ErrorCodes } from '@api/utils/errors';
import { buildSubmissionWebhookData } from '@api/services/submission/submission';

const MAX_PEER_UPDATES = 50;

export type TIntegrityCallbackOutcome = { applied: boolean; reason?: 'stale_run' };

function sumFlags(documents: TIntegrityDocumentResult[]): TIntegrityFlags {
  const total = (pick: (flags: TIntegrityFlags) => { count: number }) =>
    documents.reduce((sum, document) => sum + pick(document.flags).count, 0);

  const hiddenCharacterCount = total((flags) => flags.hiddenCharacters);
  const homoglyphCount = total((flags) => flags.homoglyphs);
  const spacingCount = total((flags) => flags.spacing);

  return {
    hiddenCharacters: { count: hiddenCharacterCount, positions: [] },
    homoglyphs: { count: homoglyphCount, positions: [] },
    spacing: { count: spacingCount, positions: [] }
  };
}

function isSpanInside(span: TIntegritySpan, textLength: number): boolean {
  return span.start < span.end && span.end <= textLength && span.sourceStart < span.sourceEnd;
}

async function emitOriginalityCompleted(check: TIntegrityCheck): Promise<void> {
  const submission = await getSubmissionById(check.submissionId);
  if (!submission?.courseId) return;

  const base = await buildSubmissionWebhookData({ ...submission, courseId: submission.courseId });
  const originalityStatus = check.status === 'completed' ? 'completed' : 'failed';
  const similarityPercent = originalityStatus === 'completed' ? check.similarityPercent : null;
  const flagCount = countIntegrityFlags(check.flags);

  await emitCourseWebhookEvent(submission.courseId, 'course.submission.originality_completed', {
    ...base,
    checkId: check.id,
    originalityStatus,
    similarityPercent,
    flagCount,
    trigger: check.trigger as 'submission' | 'recheck' | 'due_date' | 'peer_update'
  });
}

async function queuePeerUpdates(check: TIntegrityCheck, sourceDocumentIds: string[]): Promise<void> {
  const peers = await listCompletedChecksOwningDocuments(check.orgId, sourceDocumentIds, check.id);
  const isOnByExerciseId = new Map<string, boolean>();

  for (const peer of peers.slice(0, MAX_PEER_UPDATES)) {
    if (!isOnByExerciseId.has(peer.exerciseId)) {
      const isOn = await isAutomaticIntegrityCheckOn(peer.orgId, peer.exerciseId);
      isOnByExerciseId.set(peer.exerciseId, isOn);
    }
    if (!isOnByExerciseId.get(peer.exerciseId)) continue;

    await queueSubmissionIntegrityCheck(
      { orgId: peer.orgId, courseId: peer.courseId, exerciseId: peer.exerciseId, submissionId: peer.submissionId },
      'peer_update',
      null,
      { onlyWhenIdle: true }
    );
  }
}

/**
 * The check when run `runId` already stored a `status` result: a retried callback whose earlier attempt
 * committed the result but failed before finishing the work that follows it.
 */
async function findStoredRun(checkId: string, runId: string, status: 'completed' | 'failed') {
  const current = await getIntegrityCheckById(checkId);

  return current?.runId === runId && current.status === status ? current : null;
}

/**
 * Applies an engine result to the check named by the job token. Only the run the token names is applied;
 * results of a superseded run are acknowledged and dropped. Documents and sources outside the check's
 * submission or organization are discarded. A retry of a run whose result is already stored runs the
 * follow-up work again (engine cleanup, peer updates and the webhook), so a failure after the result was
 * committed is recovered by the engine's callback retry.
 */
export async function applyIntegrityCallback(
  checkId: string,
  orgId: string,
  runId: string,
  body: TIntegrityEngineCallback
): Promise<TIntegrityCallbackOutcome> {
  if (body.checkId !== checkId || body.runId !== runId) {
    throw new AppError('Callback does not match its job token', ErrorCodes.INTEGRITY_CALLBACK_MISMATCH, 400);
  }

  const check = await getIntegrityCheckById(checkId);
  if (!check || check.orgId !== orgId) {
    throw new AppError('Integrity check not found', ErrorCodes.INTEGRITY_CHECK_NOT_FOUND, 409);
  }

  if (check.runId !== runId) return { applied: false, reason: 'stale_run' };

  if (body.status === 'failed' || !body.result) {
    const stored = await completeIntegrityCheckRun(checkId, orgId, runId, {
      status: 'failed',
      errorCode: body.errorCode ?? 'engine_failed',
      engineVersion: body.engineVersion
    });
    const failed = stored ?? (await findStoredRun(checkId, runId, 'failed'));
    if (!failed) return { applied: false, reason: 'stale_run' };

    await emitOriginalityCompleted(failed);
    return { applied: true };
  }

  const ownDocuments = await listIntegrityDocumentsBySubmission(check.submissionId);
  const textLengthById = new Map(ownDocuments.map((document) => [document.id, document.text.length]));
  const documentResults = body.result.documents.filter((document) => textLengthById.has(document.documentId));
  const ownMatches = body.result.matches.filter(
    (match) => textLengthById.has(match.documentId) && !textLengthById.has(match.sourceDocumentId)
  );

  const sourceIds = [...new Set(ownMatches.map((match) => match.sourceDocumentId))];
  const knownSourceIds = new Set(await filterIntegrityDocumentIdsInOrg(orgId, sourceIds));
  const orphanSourceIds = sourceIds.filter((id) => !knownSourceIds.has(id));

  const matchRows: Omit<TNewIntegrityMatch, 'checkId'>[] = ownMatches
    .filter((match) => knownSourceIds.has(match.sourceDocumentId))
    .map((match) => {
      const textLength = textLengthById.get(match.documentId) ?? 0;

      return {
        orgId,
        documentId: match.documentId,
        sourceKind: 'submission',
        sourceDocumentId: match.sourceDocumentId,
        matchType: match.matchType,
        matchedWords: match.matchedWords,
        spans: match.spans.filter((span) => isSpanInside(span, textLength))
      };
    })
    .filter((match) => match.spans.length > 0);

  const stored = await db.transaction(async (tx) => {
    const updated = await completeIntegrityCheckRun(
      checkId,
      orgId,
      runId,
      {
        status: 'completed',
        errorCode: null,
        similarityPercent: body.result!.similarityPercent,
        flags: sumFlags(documentResults),
        documentResults,
        engineVersion: body.engineVersion
      },
      tx
    );
    if (!updated) return null;

    await replaceIntegrityMatches(checkId, matchRows, tx);

    return updated;
  });

  const completed = stored ?? (await findStoredRun(checkId, runId, 'completed'));
  if (!completed) return { applied: false, reason: 'stale_run' };

  if (orphanSourceIds.length > 0) {
    await enqueueIntegrityEngineDocumentDelete({ organizationId: orgId, documentIds: orphanSourceIds });
  }

  if (completed.trigger === 'submission') {
    await queuePeerUpdates(completed, [...knownSourceIds]);
  }

  await emitOriginalityCompleted(completed);

  return { applied: true };
}

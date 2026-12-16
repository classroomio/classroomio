import { enqueueIntegrityCheck, enqueueIntegrityExerciseRecheck } from '@cio/jobs';
import {
  clearIntegrityEngineRemovals,
  deleteIntegrityDocuments,
  failStaleIntegrityChecks,
  getIntegrityExerciseContext,
  listExercisesDueForIntegrityRecheck,
  listExpiredIntegrityDocuments,
  listPendingIntegrityEngineRemovals,
  listStaleQueuedIntegrityChecks,
  listSubmissionIdsForExercise,
  markIntegrityExerciseDueRechecked
} from '@cio/db/queries/integrity';

import { deleteIntegrityEngineDocuments, isIntegrityEngineConfigured } from './engine-client';
import { getIntegrityEntitlement } from './entitlement';
import { isAutomaticIntegrityCheckOn, queueSubmissionIntegrityCheck } from './queue';

const SUBMISSION_PAGE_SIZE = 500;
const MAX_DUE_EXERCISES_PER_RUN = 200;
const MAX_STALE_QUEUED_PER_RUN = 500;
const STALE_QUEUED_MINUTES = 15;

/**
 * Queues a check of every submission of an exercise. A due-date recheck runs only while automatic checks
 * are on for the exercise; a teacher recheck only needs the organization to be entitled.
 */
export async function recheckExerciseSubmissions(input: {
  exerciseId: string;
  organizationId: string;
  trigger: 'recheck' | 'due_date';
  requestedBy: string | null;
}): Promise<{ queued: number }> {
  const context = await getIntegrityExerciseContext(input.exerciseId);
  if (!context || context.orgId !== input.organizationId) return { queued: 0 };

  if (input.trigger === 'due_date') {
    const isOn = await isAutomaticIntegrityCheckOn(context.orgId, context.exerciseId);
    if (!isOn) return { queued: 0 };
  } else {
    const entitlement = await getIntegrityEntitlement(context.orgId);
    if (!entitlement.entitled || !entitlement.engineConfigured) return { queued: 0 };
  }

  let queued = 0;
  let afterId: string | null = null;

  for (;;) {
    const submissionIds = await listSubmissionIdsForExercise(context.exerciseId, SUBMISSION_PAGE_SIZE, afterId);

    for (const submissionId of submissionIds) {
      await queueSubmissionIntegrityCheck(
        { orgId: context.orgId, courseId: context.courseId, exerciseId: context.exerciseId, submissionId },
        input.trigger,
        input.requestedBy
      );
    }

    queued += submissionIds.length;
    if (submissionIds.length < SUBMISSION_PAGE_SIZE) break;

    afterId = submissionIds[submissionIds.length - 1];
  }

  return { queued };
}

/**
 * Schedules a recheck of every exercise whose due date passed at least `graceMinutes` ago (and within
 * `lookbackDays`), so early submitters are compared with later ones. Also enqueues checks left queued
 * without a job and fails checks the engine never answered.
 */
export async function runIntegrityDueRecheck(input: {
  graceMinutes: number;
  lookbackDays: number;
  staleProcessingMinutes: number;
}): Promise<{ exercises: number; requeuedChecks: number; staleChecks: number }> {
  const now = Date.now();
  const untilIso = new Date(now - input.graceMinutes * 60_000).toISOString();
  const fromIso = new Date(now - input.lookbackDays * 86_400_000).toISOString();
  const due = await listExercisesDueForIntegrityRecheck(fromIso, untilIso, MAX_DUE_EXERCISES_PER_RUN);

  for (const exercise of due) {
    const context = await getIntegrityExerciseContext(exercise.exerciseId);
    if (context) {
      await enqueueIntegrityExerciseRecheck({
        exerciseId: exercise.exerciseId,
        organizationId: context.orgId,
        trigger: 'due_date',
        requestedBy: null
      });
    }

    await markIntegrityExerciseDueRechecked(exercise.exerciseId, exercise.dueBy);
  }

  const queuedCutoffIso = new Date(now - STALE_QUEUED_MINUTES * 60_000).toISOString();
  const strandedChecks = await listStaleQueuedIntegrityChecks(queuedCutoffIso, MAX_STALE_QUEUED_PER_RUN);
  for (const check of strandedChecks) {
    await enqueueIntegrityCheck({ checkId: check.id, organizationId: check.orgId });
  }

  const staleCutoffIso = new Date(now - input.staleProcessingMinutes * 60_000).toISOString();
  const stale = await failStaleIntegrityChecks(staleCutoffIso);

  return { exercises: due.length, requeuedChecks: strandedChecks.length, staleChecks: stale.length };
}

/**
 * Removes the engine copies of documents deleted here, in batches per organization. A batch the engine
 * does not confirm stays pending for the next run.
 */
export async function runIntegrityEngineCleanup(batchSize: number): Promise<{ removed: number }> {
  if (!isIntegrityEngineConfigured()) return { removed: 0 };

  const pending = await listPendingIntegrityEngineRemovals(batchSize);
  const idsByOrg = new Map<string, string[]>();

  for (const removal of pending) {
    const ids = idsByOrg.get(removal.orgId) ?? [];
    ids.push(removal.documentId);
    idsByOrg.set(removal.orgId, ids);
  }

  let removed = 0;
  for (const [organizationId, documentIds] of idsByOrg) {
    await deleteIntegrityEngineDocuments(organizationId, documentIds);
    await clearIntegrityEngineRemovals(documentIds);
    removed += documentIds.length;
  }

  return { removed };
}

/**
 * Deletes documents older than their organization's retention period. Their engine copies are removed by
 * `runIntegrityEngineCleanup`.
 */
export async function runIntegrityRetention(batchSize: number): Promise<{ deleted: number }> {
  const expired = await listExpiredIntegrityDocuments(batchSize);
  const idsByOrg = new Map<string, string[]>();

  for (const document of expired) {
    const ids = idsByOrg.get(document.orgId) ?? [];
    ids.push(document.id);
    idsByOrg.set(document.orgId, ids);
  }

  let deleted = 0;
  for (const [organizationId, documentIds] of idsByOrg) {
    deleted += await deleteIntegrityDocuments(organizationId, documentIds);
  }

  return { deleted };
}

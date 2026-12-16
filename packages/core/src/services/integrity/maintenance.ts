import { enqueueIntegrityEngineDocumentDelete, enqueueIntegrityExerciseRecheck } from '@cio/jobs';
import {
  deleteIntegrityDocuments,
  failStaleIntegrityChecks,
  getIntegrityExerciseContext,
  listExercisesDueForIntegrityRecheck,
  listExpiredIntegrityDocuments,
  listSubmissionIdsForExercise,
  markIntegrityExerciseDueRechecked
} from '@cio/db/queries/integrity';

import { getIntegrityEntitlement } from './entitlement';
import { isAutomaticIntegrityCheckOn, queueSubmissionIntegrityCheck } from './queue';

const MAX_SUBMISSIONS_PER_EXERCISE_RECHECK = 2_000;
const MAX_DUE_EXERCISES_PER_RUN = 200;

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

  const submissionIds = await listSubmissionIdsForExercise(context.exerciseId, MAX_SUBMISSIONS_PER_EXERCISE_RECHECK);

  for (const submissionId of submissionIds) {
    await queueSubmissionIntegrityCheck(
      { orgId: context.orgId, courseId: context.courseId, exerciseId: context.exerciseId, submissionId },
      input.trigger,
      input.requestedBy
    );
  }

  return { queued: submissionIds.length };
}

/**
 * Schedules a recheck of every exercise whose due date passed at least `graceMinutes` ago (and within
 * `lookbackDays`), so early submitters are compared with later ones. Also fails checks the engine never
 * answered.
 */
export async function runIntegrityDueRecheck(input: {
  graceMinutes: number;
  lookbackDays: number;
  staleProcessingMinutes: number;
}): Promise<{ exercises: number; staleChecks: number }> {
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

  const staleCutoffIso = new Date(now - input.staleProcessingMinutes * 60_000).toISOString();
  const stale = await failStaleIntegrityChecks(staleCutoffIso);

  return { exercises: due.length, staleChecks: stale.length };
}

/**
 * Deletes documents older than their organization's retention period, here and on the engine.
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
    await enqueueIntegrityEngineDocumentDelete({ organizationId, documentIds });
    deleted += await deleteIntegrityDocuments(organizationId, documentIds);
  }

  return { deleted };
}

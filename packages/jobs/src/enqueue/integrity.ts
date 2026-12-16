import { JOB_NAMES, QUEUE_NAMES } from '../queues/names';
import { QUEUE_DEFAULTS } from '../queues/defaults';
import { getQueue } from '../queues/factories';
import type {
  TIntegrityCheckSubmissionPayload,
  TIntegrityDeleteEngineDocumentsPayload,
  TIntegrityPurgeEngineTenantPayload,
  TIntegrityRecheckExercisePayload
} from '../payloads/integrity';

/**
 * Enqueue the dispatch of one integrity check to the engine. Deduplicated on the check: a check already
 * waiting is not queued twice, and one queued while its dispatch runs is dispatched again after it.
 */
export async function enqueueIntegrityCheck(payload: TIntegrityCheckSubmissionPayload): Promise<void> {
  await getQueue(QUEUE_NAMES.integrity).add(JOB_NAMES.integrity.checkSubmission, payload, {
    ...QUEUE_DEFAULTS[QUEUE_NAMES.integrity],
    deduplication: { id: `integrity-check-${payload.checkId}`, keepLastIfActive: true }
  });
}

/**
 * Enqueue a recheck of every submission of an exercise. A due-date recheck is deduplicated on the
 * exercise, so repeated due-date scans do not queue it again while it waits or runs.
 */
export async function enqueueIntegrityExerciseRecheck(payload: TIntegrityRecheckExercisePayload): Promise<void> {
  const deduplication =
    payload.trigger === 'due_date' ? { id: `integrity-due-recheck-${payload.exerciseId}` } : undefined;

  await getQueue(QUEUE_NAMES.integrity).add(JOB_NAMES.integrity.recheckExercise, payload, {
    ...QUEUE_DEFAULTS[QUEUE_NAMES.integrity],
    deduplication
  });
}

/**
 * Enqueue removal of documents from the organization's corpus on the engine.
 */
export async function enqueueIntegrityEngineDocumentDelete(
  payload: TIntegrityDeleteEngineDocumentsPayload
): Promise<void> {
  await getQueue(QUEUE_NAMES.integrity).add(
    JOB_NAMES.integrity.deleteEngineDocuments,
    payload,
    QUEUE_DEFAULTS[QUEUE_NAMES.integrity]
  );
}

/**
 * Enqueue a purge of everything the engine holds for an organization.
 */
export async function enqueueIntegrityEngineTenantPurge(payload: TIntegrityPurgeEngineTenantPayload): Promise<void> {
  await getQueue(QUEUE_NAMES.integrity).add(JOB_NAMES.integrity.purgeEngineTenant, payload, {
    ...QUEUE_DEFAULTS[QUEUE_NAMES.integrity],
    deduplication: { id: `integrity-tenant-purge-${payload.organizationId}` }
  });
}

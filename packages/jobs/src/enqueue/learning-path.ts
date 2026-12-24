import { createHash } from 'node:crypto';
import type { JobsOptions } from 'bullmq';

import { JOB_NAMES, QUEUE_NAMES } from '../queues/names';
import { QUEUE_DEFAULTS } from '../queues/defaults';
import { getQueue } from '../queues/factories';
import type {
  TLearningPathEnrollmentRuleSyncPayload,
  TLearningPathProgressSyncPayload,
  TPathBulkEnrollPayload
} from '../payloads/learning-path';

/**
 * Builds the deterministic jobId for a bulk enroll payload. Sorted member
 * keys keep the id stable regardless of input order, and `enqueuedAt`
 * scopes it to one admin decision. A fixed jobId stops BullMQ's automatic
 * resend from creating a duplicate job while offline.
 *
 * BullMQ rejects custom ids containing `:` (outside its legacy 3-part
 * repeatable format), so parts are joined with `_` and `enqueuedAt` is
 * folded into the hash rather than embedded as an ISO string.
 */
export function buildPathBulkEnrollJobId(payload: TPathBulkEnrollPayload): string {
  const keys = payload.members.map((member) => member.profileId ?? member.email ?? '').sort();
  const hash = createHash('sha256')
    .update(`${payload.enqueuedAt ?? ''}\n${keys.join('\n')}`)
    .digest('hex');

  return `path-bulk-enroll_${payload.pathId}_${hash}`;
}

/**
 * Enqueue a learning-path member add too large for the request. Returns the
 * BullMQ job id so the dashboard can poll it.
 *
 * Uses a deterministic jobId so BullMQ's auto-resend while offline does not
 * create a duplicate job.
 */
export async function enqueuePathBulkEnroll(
  payload: TPathBulkEnrollPayload,
  options: JobsOptions = {}
): Promise<string | undefined> {
  const jobId = buildPathBulkEnrollJobId(payload);
  const job = await getQueue(QUEUE_NAMES.audience).add(JOB_NAMES.audience.pathBulkEnroll, payload, {
    ...QUEUE_DEFAULTS[QUEUE_NAMES.audience],
    ...options,
    jobId: options.jobId ?? jobId
  });

  return job.id;
}

/** How long a path-wide progress sync waits for more changes to the same path before it runs. */
export const LEARNING_PATH_SYNC_DEBOUNCE_MS = 5_000;

/**
 * Debounces path-wide syncs of one path: the job waits `LEARNING_PATH_SYNC_DEBOUNCE_MS`, and an add
 * while it waits replaces it, so a burst of changes (a bulk publish) runs once on the final state. An
 * add while it runs is kept and runs after it. Once the job finishes, the next add starts a new one.
 */
export function buildPathWideSyncJobOptions(pathId: string): JobsOptions {
  return {
    delay: LEARNING_PATH_SYNC_DEBOUNCE_MS,
    deduplication: { id: `learning-path-progress-sync_${pathId}`, replace: true, keepLastIfActive: true }
  };
}

/** How long the retry job for the members a path-wide sync failed waits before it runs. */
export const LEARNING_PATH_SYNC_RETRY_DELAY_MS = 60_000;

/**
 * Enqueue a learning-path progress sync. Idempotent to run twice: each run
 * re-derives the cache from lesson completions and submissions. A sync of the
 * whole path (no `profileIds`) is debounced per path; a sync of given members
 * is a job of its own. `options` override the defaults.
 */
export async function enqueueLearningPathProgressSync(
  payload: TLearningPathProgressSyncPayload,
  options: JobsOptions = {}
): Promise<string> {
  const debounceOptions = payload.profileIds ? {} : buildPathWideSyncJobOptions(payload.pathId);
  const job = await getQueue(QUEUE_NAMES.maintenance).add(JOB_NAMES.maintenance.learningPathProgressSync, payload, {
    ...QUEUE_DEFAULTS[QUEUE_NAMES.maintenance],
    ...debounceOptions,
    ...options
  });

  return job.id ?? '';
}

/** Enqueue an enrollment-rule sync. Idempotent: each run re-derives membership from the groups. */
export async function enqueueLearningPathEnrollmentRuleSync(
  payload: TLearningPathEnrollmentRuleSyncPayload
): Promise<string> {
  const job = await getQueue(QUEUE_NAMES.maintenance).add(
    JOB_NAMES.maintenance.learningPathEnrollmentRuleSync,
    payload,
    QUEUE_DEFAULTS[QUEUE_NAMES.maintenance]
  );

  return job.id ?? '';
}

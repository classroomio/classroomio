import { JOB_NAMES, QUEUE_NAMES } from '../queues/names';
import { QUEUE_DEFAULTS } from '../queues/defaults';
import { getQueue } from '../queues/factories';
import type {
  TAdmitMediaJobInput,
  TAssetStorageCleanupPayload,
  TCourseRoleReconcilePayload
} from '../payloads/maintenance';

/** Deletes are idempotent and usually nothing else remembers these files, so a storage outage of about two hours is ridden out. */
const ASSET_STORAGE_CLEANUP_ATTEMPTS = 8;

/**
 * Enqueue the removal of object-storage files no asset needs any more. The payload carries the concrete
 * buckets/keys/prefixes because the database may no longer record them by the time this runs.
 */
export async function enqueueAssetStorageCleanup(payload: TAssetStorageCleanupPayload): Promise<string> {
  const job = await getQueue(QUEUE_NAMES.maintenance).add(JOB_NAMES.maintenance.assetStorageCleanup, payload, {
    ...QUEUE_DEFAULTS[QUEUE_NAMES.maintenance],
    attempts: ASSET_STORAGE_CLEANUP_ATTEMPTS
  });

  return job.id ?? '';
}

/**
 * Enqueue a reconciliation of one person's course roles against their current org role.
 */
export async function enqueueCourseRoleReconcile(payload: TCourseRoleReconcilePayload): Promise<string> {
  const job = await getQueue(QUEUE_NAMES.maintenance).add(
    JOB_NAMES.maintenance.courseRoleReconcile,
    payload,
    QUEUE_DEFAULTS[QUEUE_NAMES.maintenance]
  );

  return job.id ?? '';
}

/**
 * Governs *genuine* processing failures only (an enqueue error, a bad
 * payload, an unexpected exception from `startMediaJob`) — not a capacity
 * rejection, which the worker reschedules via `job.moveToDelayed` instead of
 * throwing, so it never consumes this budget. Tuned like the `webhooks`
 * queue's retry policy for the same reason: a handful of attempts with
 * backoff is enough to ride out a transient infra blip, and anything more
 * than that is a real failure worth dead-lettering.
 */
export const ADMIT_MEDIA_JOB_RETRY_OPTS = {
  attempts: 8,
  backoff: { type: 'exponential' as const, delay: 30_000 },
  removeOnComplete: { age: 86_400, count: 1_000 },
  removeOnFail: { age: 7 * 86_400 }
};

/** Fixed poll interval while only waiting for the organization's single concurrent-job slot to free up. */
export const ADMIT_MEDIA_JOB_CAPACITY_RETRY_DELAY_MS = 30_000;

/**
 * Upper bound on capacity-wait retries, tracked separately from
 * `ADMIT_MEDIA_JOB_RETRY_OPTS.attempts` so a deep queue of legitimate
 * same-organization uploads (each possibly a long transcription job) can't
 * exhaust the genuine-failure budget just by waiting its turn. Comfortably
 * longer than the media-job reaper's own worst case (5-minute sweep interval
 * + 30-minute staleness cutoff) for freeing a stuck slot, so a wait this long
 * only happens from real, serialized work ahead of it.
 */
export const ADMIT_MEDIA_JOB_MAX_CAPACITY_RETRIES = 240;

/**
 * Whether an admission failure only means "try again once the slot frees up".
 * Every kind waits out `CONFLICT`: both `startMediaJob` and
 * `startTranscriptionOnlyMediaJob` take the same asset-scoped lock, so a
 * `CONFLICT` here always means another job already owns the asset — not a
 * design choice specific to transcription — and has to finish first.
 */
export function isAdmitMediaJobWaitCode(_kind: TAdmitMediaJobInput['kind'], code: string | null): boolean {
  if (code === 'ORG_MEDIA_JOB_LIMIT_REACHED') return true;

  return code === 'CONFLICT';
}

/**
 * Decides, from a raw `admit-media-job` processing failure, whether it was a
 * capacity rejection that should be waited out instead of counted as a
 * genuine failure. Pure and Redis-free so the capacity-wait-budget logic can
 * be tested without a BullMQ `Job`/`Worker`; the caller performs the actual
 * `job.updateData`/`job.moveToDelayed`/`DelayedError` side effects.
 */
export function decideAdmitMediaJobCapacityRetry(
  isCapacityRejection: boolean,
  capacityRetries: number
): { shouldRetry: boolean; nextCapacityRetries: number } {
  const shouldRetry = isCapacityRejection && capacityRetries < ADMIT_MEDIA_JOB_MAX_CAPACITY_RETRIES;

  return { shouldRetry, nextCapacityRetries: capacityRetries + 1 };
}

function admitMediaJobId(assetId: string, kind: TAdmitMediaJobInput['kind'] = 'pipeline'): string {
  return `${kind === 'transcription' ? 'admit-transcription-job' : 'admit-media-job'}-${assetId}`;
}

/**
 * True while an asset's admission of the given kind is waiting for its turn or running, which is
 * before its `media_job` row exists. A finished or failed admission is not pending.
 */
export async function isMediaJobAdmissionPending(
  assetId: string,
  kind: TAdmitMediaJobInput['kind'] = 'pipeline'
): Promise<boolean> {
  const queue = getQueue(QUEUE_NAMES.maintenance);
  const job = await queue.getJob(admitMediaJobId(assetId, kind));

  if (!job) return false;

  const state = await job.getState();

  return state !== 'completed' && state !== 'failed' && state !== 'unknown';
}

/**
 * Enqueue the start of a lesson-video media job (or, with `kind: 'transcription'`, a transcription-only job) for an asset. A duplicate
 * enqueue for the same asset (e.g. a retried request) while an earlier one is
 * still waiting, running, or already succeeded is dropped rather than
 * admitted twice. A *failed* earlier admission (retries exhausted) is removed
 * first so the deterministic job id doesn't block a fresh attempt — BullMQ
 * ignores `.add()` with an id that already exists in any state, terminal or
 * not.
 */
export async function enqueueAdmitMediaJob(payload: TAdmitMediaJobInput): Promise<string> {
  const queue = getQueue(QUEUE_NAMES.maintenance);
  const jobId = admitMediaJobId(payload.assetId, payload.kind);

  const existing = await queue.getJob(jobId);
  if (existing && (await existing.isFailed())) {
    await existing.remove();
  }

  const job = await queue.add(JOB_NAMES.maintenance.admitMediaJob, payload, {
    ...ADMIT_MEDIA_JOB_RETRY_OPTS,
    jobId
  });

  return job.id ?? '';
}

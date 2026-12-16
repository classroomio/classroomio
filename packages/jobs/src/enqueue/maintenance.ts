import { JOB_NAMES, QUEUE_NAMES } from '../queues/names';
import { QUEUE_DEFAULTS } from '../queues/defaults';
import { getQueue } from '../queues/factories';
import type {
  TAdmitMediaJobPayload,
  TAssetStorageCleanupPayload,
  TCourseRoleReconcilePayload
} from '../payloads/maintenance';

/**
 * Enqueue a background sweep of a deleted asset's object-storage files. The
 * payload carries the concrete buckets/keys/prefixes because the asset row is
 * already deleted by the time this runs.
 */
export async function enqueueAssetStorageCleanup(payload: TAssetStorageCleanupPayload): Promise<string> {
  const job = await getQueue(QUEUE_NAMES.maintenance).add(
    JOB_NAMES.maintenance.assetStorageCleanup,
    payload,
    QUEUE_DEFAULTS[QUEUE_NAMES.maintenance]
  );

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
 * Admission can fail for an hour's worth of retries purely because the
 * organization's single concurrent media-job slot is held by someone else's
 * upload — that's the expected, common case this job exists to wait out, not
 * an error. The maintenance queue's own default (2 attempts) is tuned for
 * actual failures, so this overrides it with a longer, webhook-delivery-style
 * backoff instead.
 */
export const ADMIT_MEDIA_JOB_RETRY_OPTS = {
  attempts: 8,
  backoff: { type: 'exponential' as const, delay: 30_000 },
  removeOnComplete: { age: 86_400, count: 1_000 },
  removeOnFail: { age: 7 * 86_400 }
};

/**
 * Enqueue the start of a lesson-video media job for an asset. A duplicate
 * enqueue for the same asset (e.g. a retried request) is dropped rather than
 * admitted twice.
 */
export async function enqueueAdmitMediaJob(payload: TAdmitMediaJobPayload): Promise<string> {
  const job = await getQueue(QUEUE_NAMES.maintenance).add(JOB_NAMES.maintenance.admitMediaJob, payload, {
    ...ADMIT_MEDIA_JOB_RETRY_OPTS,
    jobId: `admit-media-job-${payload.assetId}`
  });

  return job.id ?? '';
}

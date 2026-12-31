import { JOB_NAMES, QUEUE_NAMES } from '../queues/names';
import { QUEUE_DEFAULTS } from '../queues/defaults';
import { getQueue } from '../queues/factories';
import type { TAssetStorageCleanupPayload } from '../payloads/storage-cleanup';

/**
 * Enqueue the removal of object-storage files no asset needs any more, on the `storage-cleanup` queue so a storage
 * outage cannot hold up the maintenance worker. The payload carries the concrete buckets, keys and prefixes because
 * the database may no longer record them by the time this runs. `jobId` makes a repeated enqueue of the same cleanup,
 * such as a dead-letter replay, add nothing while the first job is still held.
 */
export async function enqueueAssetStorageCleanup(
  payload: TAssetStorageCleanupPayload,
  options: { jobId?: string } = {}
): Promise<string> {
  const job = await getQueue(QUEUE_NAMES.storageCleanup).add(JOB_NAMES.storageCleanup.assetStorageCleanup, payload, {
    ...QUEUE_DEFAULTS[QUEUE_NAMES.storageCleanup],
    jobId: options.jobId
  });

  return job.id ?? '';
}

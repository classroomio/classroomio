import { recordDeadLetterJob } from '@cio/db/queries';
import { QUEUE_NAMES, ZAssetStorageCleanupPayload, type TAssetStorageCleanupPayload } from '@cio/jobs';
import { purgeAssetStorage } from '@cio/core/services/assets/assets';

import { errorMessage } from '../../utils/cancel';
import { log } from '../../utils/logger';

/**
 * Removes the files, prefixes and unfinished uploads a cleanup job names.
 * @throws when storage refuses or does not answer, so BullMQ retries the job.
 */
export async function processAssetStorageCleanup(data: unknown): Promise<{ assetId: string }> {
  const payload = ZAssetStorageCleanupPayload.parse(data ?? {});
  await purgeAssetStorage(payload);

  log.info('asset-storage-cleanup-done', {
    assetId: payload.assetId,
    prefixes: payload.prefixes.length,
    keys: payload.keys.length,
    unfinishedUploads: payload.unfinishedVideoUploadPrefixes?.length ?? 0
  });

  return { assetId: payload.assetId };
}

type TFailedCleanupJob = {
  name: string;
  id?: string | null;
  data: unknown;
  attemptsMade: number;
  opts: { attempts?: number };
};

/**
 * Keeps a cleanup that used all its attempts as a dead letter with its whole payload, since nothing else records
 * where those files are, so it can be replayed once storage answers again. Earlier attempts are only logged.
 */
export async function handleFailedAssetStorageCleanup(job: TFailedCleanupJob, error: Error): Promise<void> {
  const payload = (job.data ?? {}) as Partial<TAssetStorageCleanupPayload>;

  log.error('asset-storage-cleanup-failed', {
    assetId: payload.assetId,
    attempt: job.attemptsMade,
    error: errorMessage(error)
  });

  if (job.attemptsMade < (job.opts.attempts ?? 1)) return;

  await recordDeadLetterJob({
    organizationId: payload.organizationId ?? null,
    domain: 'media',
    runId: null,
    queueName: QUEUE_NAMES.storageCleanup,
    jobName: job.name,
    bullmqJobId: job.id ?? null,
    payload: job.data as Record<string, unknown>,
    error: { code: 'WORKER_EXHAUSTED_RETRIES', message: errorMessage(error), stack: error.stack },
    attempts: job.attemptsMade
  });
}

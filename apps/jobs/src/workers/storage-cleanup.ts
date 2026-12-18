import './../bootstrap';

import { Worker } from 'bullmq';

import { JOB_NAMES, QUEUE_NAMES, createRedisConnection } from '@cio/jobs';

import {
  handleFailedAssetStorageCleanup,
  processAssetStorageCleanup
} from '../processors/storage-cleanup/asset-storage-cleanup';
import { errorMessage } from '../utils/cancel';
import { log } from '../utils/logger';
import { registerWorkerShutdown } from '../utils/shutdown';

/**
 * Deletes object-storage files no asset needs any more: what a deleted asset or a finished or failed video import
 * left behind. It has its own queue and worker so a storage service that stops answering slows only these jobs, not
 * the maintenance worker that admits media processing and runs the reapers. Each storage request gives up after
 * 15 seconds, and a cleanup that fails is retried with a growing delay.
 */
const CONCURRENCY = 2;
const connection = createRedisConnection();

const worker = new Worker(
  QUEUE_NAMES.storageCleanup,
  async (job) => {
    if (job.name !== JOB_NAMES.storageCleanup.assetStorageCleanup) {
      throw new Error(`Unknown storage-cleanup job: ${job.name}`);
    }

    return processAssetStorageCleanup(job.data);
  },
  { connection, concurrency: CONCURRENCY }
);

const pendingFailureHandlers = new Set<Promise<void>>();

worker.on('failed', (job, err) => {
  if (!job) return;

  const handler = handleFailedAssetStorageCleanup(job, err)
    .catch((handlerError) => {
      log.error('storage-cleanup-failure-handler-error', { bullmqJobId: job.id, error: errorMessage(handlerError) });
    })
    .finally(() => {
      pendingFailureHandlers.delete(handler);
    });

  pendingFailureHandlers.add(handler);
});

worker.on('ready', () =>
  log.info('storage-cleanup-ready', { concurrency: CONCURRENCY, queue: QUEUE_NAMES.storageCleanup })
);
worker.on('error', (err) => log.error('storage-cleanup-error', { error: errorMessage(err) }));

registerWorkerShutdown('storage-cleanup', async () => {
  log.info('storage-cleanup-shutdown');
  await worker.close();

  while (pendingFailureHandlers.size > 0) {
    await Promise.allSettled([...pendingFailureHandlers]);
  }

  await connection.quit();
});

import './../bootstrap';

import { Worker } from 'bullmq';

import { JOB_NAMES, QUEUE_NAMES, ZVideoImportPayload, createRedisConnection } from '@cio/jobs';

import { env } from '../config/env';
import { handleFailedVideoImport, processVideoImport } from '../processors/media-import/import-video';
import { errorMessage } from '../utils/cancel';
import { log } from '../utils/logger';
import { registerWorkerShutdown } from '../utils/shutdown';

/**
 * Downloads videos imported from a link into the videos bucket, then hands them to the same
 * processing and HLS encode as a direct upload. A download can run for a long time, so the lock is
 * generous; BullMQ renews it while the job runs. A deploy that stops the worker mid download stalls the job,
 * which then starts again, so a few stalls are allowed before it fails.
 */
const concurrency = Number.parseInt(env.MEDIA_IMPORT_WORKER_CONCURRENCY ?? '2', 10) || 2;
const LOCK_DURATION_MS = 5 * 60 * 1_000;
const MAX_STALLED_COUNT = 3;
const connection = createRedisConnection();

const worker = new Worker(
  QUEUE_NAMES.mediaImport,
  async (job) => {
    if (job.name !== JOB_NAMES.mediaImport.importVideo) {
      throw new Error(`Unknown media-import job: ${job.name}`);
    }

    const payload = ZVideoImportPayload.parse(job.data);
    const result = await processVideoImport(payload);
    log.info('media-import-done', { assetId: payload.assetId, status: result.status });

    return result;
  },
  { connection, concurrency, lockDuration: LOCK_DURATION_MS, maxStalledCount: MAX_STALLED_COUNT }
);

const pendingFailureHandlers = new Set<Promise<void>>();

worker.on('failed', (job, err) => {
  if (!job) return;

  const handler = handleFailedVideoImport(job, err)
    .catch((handlerError) => {
      const error = errorMessage(handlerError);
      log.error('media-import-failure-handler-error', { bullmqJobId: job.id, error });
    })
    .finally(() => {
      pendingFailureHandlers.delete(handler);
    });

  pendingFailureHandlers.add(handler);
});

worker.on('ready', () => log.info('media-import-ready', { concurrency, queue: QUEUE_NAMES.mediaImport }));
worker.on('error', (err) => log.error('media-import-error', { error: errorMessage(err) }));

registerWorkerShutdown('media-import', async () => {
  log.info('media-import-shutdown');
  await worker.close();

  while (pendingFailureHandlers.size > 0) {
    await Promise.allSettled([...pendingFailureHandlers]);
  }

  await connection.quit();
});

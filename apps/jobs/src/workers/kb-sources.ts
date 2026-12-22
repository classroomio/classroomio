import './../bootstrap';

import { Queue, Worker } from 'bullmq';

import { queueDueKbSourceRuns } from '@cio/core/services/kb-sources/runs';
import { runKbSourceSync } from '@cio/core/services/kb-sources/sync';
import { JOB_NAMES, QUEUE_NAMES, ZKbSourceSyncPayload, createRedisConnection } from '@cio/jobs';

import { errorMessage } from '../utils/cancel';
import { log } from '../utils/logger';
import { registerWorkerShutdown } from '../utils/shutdown';

const concurrency = 2;
const DUE_SCAN_INTERVAL_MS = 10 * 60 * 1_000;
const connection = createRedisConnection();
const schedulerConnection = createRedisConnection();
const kbSourcesQueue = new Queue(QUEUE_NAMES.kbSources, { connection: schedulerConnection });

const worker = new Worker(
  QUEUE_NAMES.kbSources,
  async (job) => {
    log.info('kb-sources-job-start', { jobName: job.name, bullmqJobId: job.id });

    if (job.name === JOB_NAMES.kbSources.syncSource) {
      const parsed = ZKbSourceSyncPayload.safeParse(job.data);
      if (!parsed.success) {
        throw new Error(`Invalid kb-sources payload: ${parsed.error.message}`);
      }

      await runKbSourceSync(parsed.data.runId);
      return;
    }

    if (job.name === JOB_NAMES.kbSources.dueScan) {
      const queued = await queueDueKbSourceRuns();
      log.info('kb-sources-due-scan', { queued });
      return;
    }

    throw new Error(`Unknown kb-sources job: ${job.name}`);
  },
  { connection, concurrency }
);

async function registerSchedulers(): Promise<void> {
  try {
    await kbSourcesQueue.upsertJobScheduler(
      'kb-sources-due-scan-scheduler',
      { every: DUE_SCAN_INTERVAL_MS },
      { name: JOB_NAMES.kbSources.dueScan, data: {} }
    );
    log.info('kb-sources-scheduler-registered', { everyMs: DUE_SCAN_INTERVAL_MS });
  } catch (err) {
    log.error('kb-sources-scheduler-register-failed', { error: errorMessage(err) });
  }
}

void registerSchedulers();

worker.on('ready', () => log.info('kb-sources-worker-ready', { concurrency, queue: QUEUE_NAMES.kbSources }));
worker.on('failed', (job, err) => log.error('kb-sources-job-failed', { jobName: job?.name, error: errorMessage(err) }));
worker.on('error', (err) => log.error('kb-sources-worker-error', { error: errorMessage(err) }));

registerWorkerShutdown('kb-sources', async () => {
  log.info('kb-sources-worker-shutdown');
  await worker.close();
  await kbSourcesQueue.close();
  await connection.quit();
  await schedulerConnection.quit();
});

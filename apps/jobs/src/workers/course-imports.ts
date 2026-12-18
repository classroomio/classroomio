import './../bootstrap';

import { readFile, rm } from 'node:fs/promises';

import { type Job, UnrecoverableError, Worker } from 'bullmq';

import { analyzeMigrationUpload, finishExhaustedMigrationAnalysis } from '@cio/core/services/migration/analyze';
import { openMigrationUpload } from '@cio/core/services/migration/archive';
import { finishExhaustedMigrationLaunch, runMigrationLaunch } from '@cio/core/services/migration/launch';
import { finishExhaustedMigrationRun, runMigration } from '@cio/core/services/migration/runner';
import { recordDeadLetterJob } from '@cio/db/queries';
import type { TMigrationRun } from '@cio/db/types';
import {
  JOB_NAMES,
  QUEUE_NAMES,
  ZMigrationLaunchPayload,
  ZMigrationRunPayload,
  createRedisConnection
} from '@cio/jobs';

import { getStorageConfig } from '../config/storage';
import { env } from '../config/env';
import { errorMessage } from '../utils/cancel';
import { log } from '../utils/logger';
import { registerWorkerShutdown } from '../utils/shutdown';
import { downloadObjectToTempFile } from '../utils/storage';

const concurrency = Number.parseInt(env.COURSE_IMPORTS_WORKER_CONCURRENCY ?? '1', 10) || 1;
const connection = createRedisConnection();

/** The package the run was created with, stored as JSON. */
async function loadPackage(run: TMigrationRun): Promise<unknown> {
  if (!run.packageStorageKey) throw new UnrecoverableError('The run has no stored package');

  const file = await downloadObjectToTempFile(
    getStorageConfig().bucketDocuments,
    run.packageStorageKey,
    'package.json'
  );
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } finally {
    await rm(file, { force: true });
  }
}

async function download(key: string) {
  const filePath = await downloadObjectToTempFile(getStorageConfig().bucketDocuments, key, 'upload');

  return { filePath, dispose: () => rm(filePath, { force: true }) };
}

const worker = new Worker(
  QUEUE_NAMES.courseImports,
  async (job) => {
    log.info('course-imports-job-start', { jobName: job.name, bullmqJobId: job.id, attempt: job.attemptsMade + 1 });

    switch (job.name) {
      case JOB_NAMES.courseImports.analyzeMigration: {
        const payload = ZMigrationRunPayload.parse(job.data);
        const run = await analyzeMigrationUpload({ ...payload, download });
        log.info('course-imports-job-done', { bullmqJobId: job.id, runId: payload.runId, status: run?.status ?? null });

        return { status: run?.status ?? null };
      }
      case JOB_NAMES.courseImports.runMigration: {
        const payload = ZMigrationRunPayload.parse(job.data);
        const run = await runMigration({
          ...payload,
          loadPackage,
          openArchive: (upload) => openMigrationUpload(upload, download)
        });
        log.info('course-imports-job-done', { bullmqJobId: job.id, runId: payload.runId, status: run?.status ?? null });

        return { status: run?.status ?? null };
      }
      case JOB_NAMES.courseImports.launchMigration: {
        const payload = ZMigrationLaunchPayload.parse(job.data);
        const run = await runMigrationLaunch(payload);
        log.info('course-imports-job-done', {
          bullmqJobId: job.id,
          runId: payload.runId,
          launchStatus: run?.launchStatus ?? null
        });

        return { launchStatus: run?.launchStatus ?? null };
      }
      default:
        throw new UnrecoverableError(`Unknown course-imports job: ${job.name}`);
    }
  },
  { connection, concurrency }
);

/** BullMQ does not wait for failure handlers, so shutdown waits for the ones still saving a final status. */
const pendingFailureHandlers = new Set<Promise<void>>();

worker.on('failed', (job, err) => {
  if (!job) return;

  const handled = handleFailedJob(job, err).finally(() => pendingFailureHandlers.delete(handled));
  pendingFailureHandlers.add(handled);
});

async function handleFailedJob(job: Job, err: Error) {
  try {
    log.error('course-imports-job-failed', {
      jobName: job.name,
      bullmqJobId: job.id,
      attempt: job.attemptsMade,
      error: err.name
    });

    const isFinalAttempt = err instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1);
    if (!isFinalAttempt) return;

    const launch = ZMigrationLaunchPayload.safeParse(job.data);
    const payload = ZMigrationRunPayload.safeParse(job.data);
    if (job.name === JOB_NAMES.courseImports.launchMigration && launch.success) {
      await finishExhaustedMigrationLaunch(launch.data.organizationId, launch.data.runId, launch.data.launchId);
    } else if (job.name === JOB_NAMES.courseImports.analyzeMigration && payload.success) {
      await finishExhaustedMigrationAnalysis(payload.data.organizationId, payload.data.runId);
    } else if (payload.success) {
      await finishExhaustedMigrationRun(payload.data.organizationId, payload.data.runId);
    }

    await recordDeadLetterJob({
      organizationId: payload.success ? payload.data.organizationId : null,
      domain: 'course-import',
      runId: payload.success ? payload.data.runId : null,
      queueName: QUEUE_NAMES.courseImports,
      jobName: job.name,
      bullmqJobId: job.id ?? null,
      payload: job.data as Record<string, unknown>,
      error: { code: 'WORKER_EXHAUSTED_RETRIES', message: err.name },
      attempts: job.attemptsMade
    });
  } catch (handlerError) {
    log.error('course-imports-worker-failure-handler-error', {
      jobName: job.name,
      bullmqJobId: job.id,
      error: errorMessage(handlerError)
    });
  }
}

worker.on('ready', () => log.info('course-imports-worker-ready', { concurrency, queue: QUEUE_NAMES.courseImports }));
worker.on('error', (err) => log.error('course-imports-worker-error', { error: errorMessage(err) }));

registerWorkerShutdown('course-imports', async () => {
  log.info('course-imports-worker-shutdown');
  await worker.close();
  await Promise.allSettled(pendingFailureHandlers);
  await connection.quit();
});

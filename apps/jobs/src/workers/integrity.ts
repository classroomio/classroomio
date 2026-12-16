import './../bootstrap';

import { Worker } from 'bullmq';

import { recordDeadLetterJob } from '@cio/db/queries';
import { markIntegrityCheckFailed } from '@cio/db/queries/integrity';
import {
  JOB_NAMES,
  QUEUE_NAMES,
  ZIntegrityCheckSubmissionPayload,
  ZIntegrityDeleteEngineDocumentsPayload,
  ZIntegrityPurgeEngineTenantPayload,
  ZIntegrityRecheckExercisePayload,
  createRedisConnection
} from '@cio/jobs';
import { dispatchIntegrityCheck } from '@cio/core/services/integrity/dispatch';
import {
  deleteIntegrityEngineDocuments,
  isIntegrityEngineConfigured,
  purgeIntegrityEngineTenant
} from '@cio/core/services/integrity/engine-client';
import { recheckExerciseSubmissions } from '@cio/core/services/integrity/maintenance';

import { errorMessage } from '../utils/cancel';
import { env } from '../config/env';
import { log } from '../utils/logger';
import { registerWorkerShutdown } from '../utils/shutdown';

const concurrency = Number.parseInt(env.INTEGRITY_WORKER_CONCURRENCY ?? '4', 10) || 4;
const connection = createRedisConnection();

/**
 * Hands Originality checks to the integrity engine and keeps the engine's corpus in step with deletions.
 * The engine gets text and opaque ids only, and answers through the job-token callback on the API.
 */
const worker = new Worker(
  QUEUE_NAMES.integrity,
  async (job) => {
    if (job.name === JOB_NAMES.integrity.checkSubmission) {
      const { checkId, organizationId } = ZIntegrityCheckSubmissionPayload.parse(job.data);
      const outcome = await dispatchIntegrityCheck(checkId, organizationId);
      log.info('integrity-check-dispatch', { checkId, ...outcome });

      return outcome;
    }

    if (job.name === JOB_NAMES.integrity.recheckExercise) {
      const payload = ZIntegrityRecheckExercisePayload.parse(job.data);
      const result = await recheckExerciseSubmissions(payload);
      log.info('integrity-exercise-recheck', { exerciseId: payload.exerciseId, trigger: payload.trigger, ...result });

      return result;
    }

    if (job.name === JOB_NAMES.integrity.deleteEngineDocuments) {
      const { organizationId, documentIds } = ZIntegrityDeleteEngineDocumentsPayload.parse(job.data);
      if (!isIntegrityEngineConfigured()) return { deleted: 0 };

      await deleteIntegrityEngineDocuments(organizationId, documentIds);
      return { deleted: documentIds.length };
    }

    if (job.name === JOB_NAMES.integrity.purgeEngineTenant) {
      const { organizationId } = ZIntegrityPurgeEngineTenantPayload.parse(job.data);
      if (!isIntegrityEngineConfigured()) return { purged: false };

      await purgeIntegrityEngineTenant(organizationId);
      log.info('integrity-tenant-purged', { organizationId });
      return { purged: true };
    }

    throw new Error(`Unknown integrity job: ${job.name}`);
  },
  { connection, concurrency }
);

worker.on('failed', async (job, err) => {
  if (!job) return;

  log.error('integrity-job-failed', {
    jobName: job.name,
    bullmqJobId: job.id,
    attempt: job.attemptsMade,
    error: errorMessage(err)
  });

  const isFinalAttempt = job.attemptsMade >= (job.opts.attempts ?? 1);
  if (!isFinalAttempt) return;

  const data = job.data as { checkId?: string; organizationId?: string };

  if (job.name === JOB_NAMES.integrity.checkSubmission && data.checkId) {
    await markIntegrityCheckFailed(data.checkId, 'engine_unavailable', null).catch((markError) => {
      log.error('integrity-check-mark-failed-error', { checkId: data.checkId, error: errorMessage(markError) });
    });
  }

  await recordDeadLetterJob({
    organizationId: data.organizationId ?? null,
    domain: 'integrity',
    runId: data.checkId ?? null,
    queueName: QUEUE_NAMES.integrity,
    jobName: job.name,
    bullmqJobId: job.id ?? null,
    payload: job.data as Record<string, unknown>,
    error: { code: 'INTEGRITY_JOB_EXHAUSTED', message: errorMessage(err), stack: err.stack },
    attempts: job.attemptsMade
  }).catch((deadLetterErr) => {
    log.error('integrity-dead-letter-failed', { error: errorMessage(deadLetterErr) });
  });
});

worker.on('ready', () => log.info('integrity-worker-ready', { concurrency, queue: QUEUE_NAMES.integrity }));
worker.on('error', (err) => log.error('integrity-worker-error', { error: errorMessage(err) }));

registerWorkerShutdown('integrity', async () => {
  log.info('integrity-worker-shutdown');
  await worker.close();
  await connection.quit();
});

import './../bootstrap';

import { UnrecoverableError, Worker, type Job } from 'bullmq';

import { BudgetExceededError, createFetcher, ModelConfigError } from '@cio/course-builder';
import { recordDeadLetterJob } from '@cio/db/queries';
import {
  COURSE_BUILD_QUEUES,
  COURSE_BUILD_QUEUE_STAGES,
  ZCourseBuildStagePayload,
  createRedisConnection,
  type TCourseBuildQueueStage,
  type TCourseBuildStagePayload
} from '@cio/jobs';
import {
  failCourseBuild,
  failCourseBuildCourse,
  failCourseBuildRead,
  runCourseBuildDiscover,
  runCourseBuildExport,
  runCourseBuildFinish,
  runCourseBuildPlan,
  runCourseBuildRead,
  runCourseBuildUnderstand,
  runCourseBuildWrite,
  withCourseBuildStage,
  type CourseBuildHost
} from '@cio/core/services/course-builder/build';

import { env } from '../config/env';
import { imageCapturerFromEnv } from '../services/course-builder/capture-image';
import { verifyPageTheme } from '../services/course-builder/page-harness';
import { closeRenderer, rendererFromEnv } from '../services/course-builder/renderer-from-env';
import { errorMessage } from '../utils/cancel';
import { log } from '../utils/logger';
import { retrying } from '../utils/retry';

/**
 * Jobs per stage at once in one worker process. Model stages mostly wait on the API, so they run every course of a
 * build at once (4) for two builds; reads are paced per host by the shared fetcher.
 */
const DEFAULT_CONCURRENCY: Record<TCourseBuildQueueStage, number> = {
  discover: 4,
  read: 6,
  understand: 4,
  plan: 4,
  write: 8,
  finish: 8,
  export: 4
};

function concurrencyOf(stage: TCourseBuildQueueStage): number {
  const configured = (env.COURSE_BUILD_CONCURRENCY ?? '').split(',').map((value) => Number.parseInt(value, 10));
  const value = configured[COURSE_BUILD_QUEUE_STAGES.indexOf(stage)];

  return Number.isInteger(value) && value > 0 ? value : DEFAULT_CONCURRENCY[stage];
}

/** One fetcher for the whole process, so reads running at once still pace each host together. */
const fetcher = createFetcher();
const captureImage = imageCapturerFromEnv(fetcher);

async function host(): Promise<CourseBuildHost> {
  if (!env.ANTHROPIC_API_KEY) throw new UnrecoverableError('ANTHROPIC_API_KEY is not set for course builds');

  const renderer = await rendererFromEnv();

  return {
    apiKey: env.ANTHROPIC_API_KEY,
    fetcher,
    renderer,
    captureImage: captureImage ?? undefined,
    verifyPageTheme: renderer
      ? (css, signal) => verifyPageTheme((run, options) => renderer.withContext(run, options), css, signal)
      : undefined
  };
}

function requireItem(value: string | undefined, name: string): string {
  if (!value) throw new UnrecoverableError(`${name} is missing from the job payload`);

  return value;
}

async function runStage(stage: TCourseBuildQueueStage, payload: TCourseBuildStagePayload): Promise<void> {
  const { jobId } = payload;
  switch (stage) {
    case 'discover':
      return runCourseBuildDiscover(jobId, await host());
    case 'read':
      return runCourseBuildRead(jobId, requireItem(payload.sourceId, 'sourceId'), await host());
    case 'understand':
      return runCourseBuildUnderstand(jobId, await host());
    case 'plan':
      return runCourseBuildPlan(jobId, await host());
    case 'write':
      return runCourseBuildWrite(jobId, requireItem(payload.courseBuildCourseId, 'courseBuildCourseId'), await host());
    case 'finish':
      return runCourseBuildFinish(jobId, requireItem(payload.courseBuildCourseId, 'courseBuildCourseId'), await host());
    case 'export':
      return runCourseBuildExport(jobId, requireItem(payload.courseBuildCourseId, 'courseBuildCourseId'), await host());
  }
}

/** Records a stage that will not run again: a source, a course or the whole build, by what the stage worked on. */
async function settleFailure(stage: TCourseBuildQueueStage, payload: TCourseBuildStagePayload, error: Error) {
  if (stage === 'read' && payload.sourceId) return failCourseBuildRead(payload.jobId, payload.sourceId, error);
  if (payload.courseBuildCourseId) return failCourseBuildCourse(payload.jobId, payload.courseBuildCourseId, error);

  return failCourseBuild(payload.jobId, error);
}

function isFinalAttempt(job: Job, error: Error): boolean {
  return error instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1);
}

/** Waits between attempts to settle a stage that failed for good, so a short Redis or database outage does not strand its build. */
const SETTLEMENT_RETRY_DELAYS_MS = [1_000, 4_000];

const connection = createRedisConnection();
const pendingSettlements = new Set<Promise<void>>();

/**
 * Settles a stage that will not run again, trying again on failure because settling is safe to repeat, then records it
 * as a dead letter; never rejects.
 */
async function settleFinalFailure(stage: TCourseBuildQueueStage, queue: string, job: Job, err: Error) {
  const payload = ZCourseBuildStagePayload.safeParse(job.data);
  if (payload.success) {
    const settle = () => settleFailure(stage, payload.data, err);
    await retrying(settle, SETTLEMENT_RETRY_DELAYS_MS).catch((error: unknown) =>
      log.error('course-build-settle-failed', { stage, bullmqJobId: job.id, error: errorMessage(error) })
    );
  }

  try {
    await recordDeadLetterJob({
      organizationId: payload.success ? payload.data.organizationId : null,
      domain: 'course-build',
      runId: payload.success ? payload.data.jobId : null,
      queueName: queue,
      jobName: job.name,
      bullmqJobId: job.id ?? null,
      payload: job.data as Record<string, unknown>,
      error: { code: 'WORKER_EXHAUSTED_RETRIES', message: errorMessage(err), stack: err.stack },
      attempts: job.attemptsMade
    });
  } catch (error) {
    log.error('course-build-dead-letter-failed', { stage, bullmqJobId: job.id, error: errorMessage(error) });
  }
}

const workers = COURSE_BUILD_QUEUE_STAGES.map((stage) => {
  const queue = COURSE_BUILD_QUEUES[stage];
  const concurrency = concurrencyOf(stage);
  const worker = new Worker(
    queue,
    async (job) => {
      const payload = ZCourseBuildStagePayload.parse(job.data);
      log.info('course-build-stage-start', { stage, bullmqJobId: job.id, jobId: payload.jobId });
      try {
        await withCourseBuildStage(payload, () => runStage(stage, payload));
      } catch (error) {
        if (error instanceof BudgetExceededError || error instanceof ModelConfigError) {
          throw new UnrecoverableError(error.message);
        }

        throw error;
      }
      log.info('course-build-stage-done', { stage, bullmqJobId: job.id, jobId: payload.jobId });
    },
    { connection, concurrency }
  );

  worker.on('failed', (job, err) => {
    if (!job) return;

    log.error('course-build-stage-failed', { stage, bullmqJobId: job.id, error: errorMessage(err) });
    if (!isFinalAttempt(job, err)) return;

    const settlement = settleFinalFailure(stage, queue, job, err);
    pendingSettlements.add(settlement);
    void settlement.finally(() => pendingSettlements.delete(settlement));
  });
  worker.on('ready', () => log.info('course-build-worker-ready', { stage, concurrency, queue }));
  worker.on('error', (err) => log.error('course-build-worker-error', { stage, error: errorMessage(err) }));

  return worker;
});

const shutdown = async (signal: string) => {
  log.info('course-build-worker-shutdown', { signal });
  await Promise.all(workers.map((worker) => worker.close()));
  await Promise.all(pendingSettlements);
  await closeRenderer();
  await connection.quit();
  process.exit(0);
};

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

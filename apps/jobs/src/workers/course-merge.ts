import './../bootstrap';

import { Worker } from 'bullmq';

import {
  JOB_NAMES,
  QUEUE_NAMES,
  ZCourseMergeRevertPayload,
  ZCourseMergeRunPayload,
  createRedisConnection
} from '@cio/jobs';
import { revertCourseMerge, runCourseMerge } from '@cio/core/services/course/merge';

import { errorMessage } from '../utils/cancel';
import { log } from '../utils/logger';

const connection = createRedisConnection();

const worker = new Worker(
  QUEUE_NAMES.courseMerge,
  async (job) => {
    if (job.name === JOB_NAMES.courseMerge.run) {
      const data = ZCourseMergeRunPayload.parse(job.data ?? {});
      log.info('course-merge-run-start', { bullmqJobId: job.id, mergeId: data.mergeId });
      await runCourseMerge(data.mergeId);
      log.info('course-merge-run-done', { bullmqJobId: job.id, mergeId: data.mergeId });
      return { mergeId: data.mergeId };
    }

    if (job.name === JOB_NAMES.courseMerge.revert) {
      const data = ZCourseMergeRevertPayload.parse(job.data ?? {});
      log.info('course-merge-revert-start', { bullmqJobId: job.id, mergeId: data.mergeId });
      await revertCourseMerge(data.organizationId, data.mergeId, data.profileId, data.previousStatus);
      log.info('course-merge-revert-done', { bullmqJobId: job.id, mergeId: data.mergeId });
      return { mergeId: data.mergeId };
    }

    throw new Error(`Unknown course merge job: ${job.name}`);
  },
  // Serial: two merges sharing a course would race on the same enrollment rows.
  { connection, concurrency: 1 }
);

worker.on('ready', () => log.info('course-merge-worker-ready'));
worker.on('failed', (job, err) =>
  log.error('course-merge-job-failed', { jobName: job?.name, bullmqJobId: job?.id, error: errorMessage(err) })
);
worker.on('error', (err) => log.error('course-merge-worker-error', { error: errorMessage(err) }));

const shutdown = async (signal: string) => {
  log.info('course-merge-worker-shutdown', { signal });
  await worker.close();
  await connection.quit();
  process.exit(0);
};

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

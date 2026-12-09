import './../bootstrap';

import { Worker } from 'bullmq';

import {
  JOB_NAMES,
  QUEUE_NAMES,
  ZAudienceBulkActionPayload,
  ZPathBulkEnrollPayload,
  createRedisConnection
} from '@cio/jobs';
import { runQueuedAudienceBulkAction } from '@cio/core/services/organization/audience-bulk';
import { runQueuedPathBulkEnroll } from '@cio/core/services/learning-path/bulk-enroll';
import { invalidateOrgStats } from '@cio/core/utils/redis/org-stats-cache';

import { isAudienceJobExpired } from '../utils/audience-job-age';
import { errorMessage } from '../utils/cancel';
import { log } from '../utils/logger';
import { registerWorkerShutdown } from '../utils/shutdown';

const connection = createRedisConnection();

const worker = new Worker(
  QUEUE_NAMES.audience,
  async (job) => {
    if (job.name === JOB_NAMES.audience.pathBulkEnroll) {
      const data = ZPathBulkEnrollPayload.parse(job.data ?? {});

      log.info('path-bulk-enroll-start', {
        bullmqJobId: job.id,
        organizationId: data.organizationId,
        pathId: data.pathId,
        requested: data.members.length
      });

      const result = await runQueuedPathBulkEnroll(data);

      log.info('path-bulk-enroll-done', {
        bullmqJobId: job.id,
        pathId: data.pathId,
        requested: result.requested,
        enrolled: result.enrolled,
        invited: result.invited,
        failed: result.failed.length
      });

      // Returned as the job's completion value, so the status endpoint can
      // hand the client the same summary the synchronous path reports.
      return result;
    }

    if (job.name !== JOB_NAMES.audience.bulkAction) {
      throw new Error(`Unknown audience job: ${job.name}`);
    }

    if (isAudienceJobExpired(job.timestamp)) {
      throw new Error('Audience bulk action is more than 24 hours old; nothing further was applied');
    }

    const data = ZAudienceBulkActionPayload.parse(job.data ?? {});

    log.info('audience-bulk-action-start', {
      bullmqJobId: job.id,
      organizationId: data.organizationId,
      action: data.action,
      requested: data.memberIds.length
    });

    const result = await runQueuedAudienceBulkAction(data);

    if (data.action === 'delete' && result.succeeded > 0) {
      void invalidateOrgStats(data.organizationId).catch(() => {});
    }

    log.info('audience-bulk-action-done', {
      bullmqJobId: job.id,
      action: data.action,
      requested: result.requested,
      succeeded: result.succeeded,
      failed: result.failed.length
    });

    // Returned as the job's completion value, so the status endpoint can hand
    // the client the same `completed` payload the synchronous path returns.
    return result;
  },
  // Serial: two concurrent lifecycle jobs for one org would race on the same
  // membership rows and on the plan's seat count.
  { connection, concurrency: 1 }
);

worker.on('ready', () => log.info('audience-worker-ready'));
worker.on('failed', (job, err) =>
  log.error('audience-job-failed', { jobName: job?.name, bullmqJobId: job?.id, error: errorMessage(err) })
);
worker.on('error', (err) => log.error('audience-worker-error', { error: errorMessage(err) }));

registerWorkerShutdown('audience', async () => {
  log.info('audience-worker-shutdown');
  await worker.close();
  await connection.quit();
});

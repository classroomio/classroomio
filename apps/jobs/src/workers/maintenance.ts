import './../bootstrap';

import { DelayedError, Queue, Worker } from 'bullmq';
import { AppError, ErrorCodes } from '@cio/utils/errors';

import { runTrackingRollupDaily, runTrackingRollupRecent } from '@cio/tracking';
import { reapStaleVideoImports } from '@cio/core/services/assets/video-import';
import { sendInstanceTelemetry } from '@cio/core/services/instance-telemetry';
import { reconcileCourseRolesToOrgRole } from '@cio/core/services/organization/course-roles';
import { startMediaJob, startTranscriptionOnlyMediaJob } from '@cio/core/services/jobs/media-jobs';
import {
  reconcileLearningPathProgress,
  runLearningPathProgressSyncJob
} from '@cio/core/services/learning-path/progress-sync';
import {
  countUnreplayedDeadLetterJobsOlderThan,
  listStaleMediaJobs,
  pruneDeadLetterJobsOlderThan,
  reapStuckHlsEncodes,
  reapStuckMediaJobs,
  recordDeadLetterJob,
  touchMediaJobs,
  type StaleMediaJobRow
} from '@cio/db/queries';
import { deleteExpiredWebhookEvents, listWebhookIdsWithDueDeliveries } from '@cio/db/queries/webhook';
import {
  listEarlyAdopterClaimsDueForReminder,
  markEarlyAdopterClaimReminded,
  reconcileMemberLastActive
} from '@cio/db/queries/organization';
import { buildEarlyAdopterClaimUrl, deriveEarlyAdopterClaimToken } from '@cio/core/services/early-adopter/claim-token';
import { capAutoBlockVersionsPerLocale, pruneAutoBlockVersions } from '@cio/db/queries/block/version';
import { purgeExpiredDeletedBlocks, pruneLessonRevisions } from '@cio/db/queries/block';
import { runScormRetention } from '@cio/core/services/activity/retention';
import { reapStalledMigrationLaunches } from '@cio/core/services/migration/launch';
import { reapStalledMigrationRuns } from '@cio/core/services/migration/runner';
import {
  ADMIT_MEDIA_JOB_CAPACITY_RETRY_DELAY_MS,
  decideAdmitMediaJobCapacityRetry,
  isAdmitMediaJobWaitCode,
  JOB_NAMES,
  LEARNING_PATH_SYNC_RETRY_DELAY_MS,
  QUEUE_NAMES,
  type TAdmitMediaJobPayload,
  ZAdmitMediaJobPayload,
  ZAnalyticsDailyRollupPayload,
  ZAssetStorageCleanupPayload,
  enqueueAssetStorageCleanup,
  ZCourseRoleReconcilePayload,
  ZDeadLetterCleanupPayload,
  ZEarlyAdopterClaimReminderPayload,
  ZLearningPathProgressReconcilePayload,
  ZLearningPathProgressSyncPayload,
  ZLessonVersionRetentionPayload,
  ZMediaJobReapPayload,
  ZMemberActivityReconcilePayload,
  ZMigrationRunReapPayload,
  ZRetentionCompactPayload,
  ZWebhookRetentionPayload,
  ZScormRetentionPayload,
  createRedisConnection,
  enqueueEmailSend,
  enqueueLearningPathProgressSync,
  enqueueWebhookDelivery,
  withQueueDeadline
} from '@cio/jobs';

import { errorMessage } from '../utils/cancel';
import { raiseAlert } from '../utils/alert';
import { buildMediaQueueByJobName } from '../utils/media-queues';
import {
  overdueRows,
  partitionStaleMediaJobs,
  removeReapedHlsEncodeJob,
  removeStuckMediaJobSteps
} from '../utils/reap-bullmq';
import { log } from '../utils/logger';
import { registerWorkerShutdown } from '../utils/shutdown';

/** How long a job waits to enqueue its follow-up before it fails and its own retry takes over. */
const RETRY_ENQUEUE_DEADLINE_MS = 10_000;

const DEAD_LETTER_ALERT_AFTER_MS = 60 * 60 * 1_000;

const connection = createRedisConnection();

const worker = new Worker(
  QUEUE_NAMES.maintenance,
  async (job, token) => {
    if (job.name === JOB_NAMES.maintenance.deadLetterCleanup) {
      const data = ZDeadLetterCleanupPayload.parse(job.data ?? {});
      const cutoff = new Date(Date.now() - data.olderThanDays * 86_400 * 1_000).toISOString();
      const deleted = await pruneDeadLetterJobsOlderThan(cutoff);
      log.info('dead-letter-cleanup-done', { deleted, cutoff });
      return { deleted };
    }

    if (job.name === JOB_NAMES.maintenance.admitMediaJob) {
      const data = ZAdmitMediaJobPayload.parse(job.data ?? {});

      try {
        const mediaJob =
          data.kind === 'transcription'
            ? await startTranscriptionOnlyMediaJob({
                organizationId: data.organizationId,
                assetId: data.assetId,
                triggeredByProfileId: data.triggeredByProfileId
              })
            : await startMediaJob({
                organizationId: data.organizationId,
                assetId: data.assetId,
                storageKey: data.storageKey,
                triggeredByProfileId: data.triggeredByProfileId
              });
        log.info('admit-media-job-done', {
          assetId: data.assetId,
          organizationId: data.organizationId,
          mediaJobId: mediaJob.id,
          attempt: job.attemptsMade + 1
        });
        return { mediaJobId: mediaJob.id };
      } catch (error) {
        const errorCode = error instanceof AppError ? error.code : null;
        const isCapacityRejection = isAdmitMediaJobWaitCode(data.kind, errorCode);
        const capacityRetries = (job.data as { capacityRetries?: number }).capacityRetries ?? 0;
        const decision = decideAdmitMediaJobCapacityRetry(isCapacityRejection, capacityRetries);

        // Waiting for another upload in the same organization to finish is the
        // expected, common case this job exists to ride out — not a failure.
        // Reschedule it via `moveToDelayed`/`DelayedError` instead of
        // rethrowing, so a deep queue of legitimate same-organization uploads
        // can't exhaust the genuine-failure attempt budget just by waiting
        // its turn. Once the capacity-wait budget is exhausted too, fall
        // through and let it fail for real so it still gets dead-lettered.
        if (decision.shouldRetry) {
          await job.updateData({ ...data, capacityRetries: decision.nextCapacityRetries });
          await job.moveToDelayed(Date.now() + ADMIT_MEDIA_JOB_CAPACITY_RETRY_DELAY_MS, token);
          throw new DelayedError();
        }

        throw error;
      }
    }

    if (job.name === JOB_NAMES.maintenance.retentionCompact) {
      ZRetentionCompactPayload.parse(job.data ?? {});
      // Retention windows for media_job, job_step, email_delivery to be wired
      // alongside their respective queries. Logged for now so the schedule
      // is observable without silently dropping data.
      log.info('retention-compact-noop', { reason: 'not-yet-implemented' });
      return { compacted: 0 };
    }

    if (job.name === JOB_NAMES.maintenance.lessonVersionRetention) {
      const data = ZLessonVersionRetentionPayload.parse(job.data ?? {});
      const thinned = await pruneAutoBlockVersions({
        keepAllHours: data.keepAllHours,
        hourlyDays: data.hourlyDays,
        dailyDays: data.dailyDays
      });
      const capped = await capAutoBlockVersionsPerLocale(data.maxAutoPerLanguage);
      const purgedBlocks = await purgeExpiredDeletedBlocks(data.deletedBlockDays);
      const prunedRevisions = await pruneLessonRevisions({
        keepAllDays: data.revisionKeepAllDays,
        dailyDays: data.revisionDailyDays
      });

      log.info('lesson-version-retention-done', {
        thinned,
        capped,
        purgedBlocks,
        prunedRevisions,
        keepAllHours: data.keepAllHours,
        hourlyDays: data.hourlyDays,
        dailyDays: data.dailyDays,
        maxAutoPerLanguage: data.maxAutoPerLanguage
      });

      return { thinned, capped, purgedBlocks, prunedRevisions };
    }

    if (job.name === JOB_NAMES.maintenance.mediaJobReap) {
      const data = ZMediaJobReapPayload.parse(job.data ?? {});
      const nowMs = Date.now();
      const cutoffIso = new Date(nowMs - data.staleAfterMinutes * 60 * 1_000).toISOString();
      const staleRows = await listStaleMediaJobs(cutoffIso);
      const { active, waiting, stuck } = await partitionStaleMediaJobs(staleRows, QUEUE_BY_JOB_NAME);

      const removals = await Promise.all(
        stuck.map(async (row) => ({ row, result: await removeStuckMediaJobSteps(row, QUEUE_BY_JOB_NAME) }))
      );
      const removedIds = removals.filter(({ result }) => result.outcome === 'removed').map(({ row }) => row.id);
      const keptRows = removals.filter(({ result }) => result.outcome !== 'removed');

      const liveIds = [...active, ...waiting, ...keptRows.map(({ row }) => row)].map((row) => row.id);
      await touchMediaJobs(liveIds);

      if (active.length > 0 || waiting.length > 0) {
        log.info('media-job-reap-skipped-live', {
          active: active.length,
          waiting: waiting.length,
          activeIds: active.map((row) => row.id),
          waitingIds: waiting.map((row) => row.id)
        });
      }

      for (const { row, result } of keptRows) {
        const fields = { mediaJobId: row.id, assetId: row.assetId, organizationId: row.organizationId };

        if (result.outcome === 'blocked') {
          log.info('media-job-reap-deferred-live', { ...fields, liveSteps: result.liveSteps });
        } else if (result.outcome === 'failed') {
          raiseAlert('media-job-reap-remove-failed', { ...fields, status: row.status, failures: result.failures });
        }
      }

      const waitingOverdue = overdueRows(waiting, nowMs - data.waitingAlertAfterMinutes * 60 * 1_000);
      if (waitingOverdue.length > 0) {
        raiseAlert('media-job-waiting-too-long', {
          thresholdMinutes: data.waitingAlertAfterMinutes,
          rows: waitingOverdue.map(describeOverdueRow)
        });
      }

      const activeOverdue = overdueRows(active, nowMs - data.activeAlertAfterMinutes * 60 * 1_000);
      if (activeOverdue.length > 0) {
        raiseAlert('media-job-active-too-long', {
          thresholdMinutes: data.activeAlertAfterMinutes,
          rows: activeOverdue.map(describeOverdueRow)
        });
      }

      const reaped = await reapStuckMediaJobs(cutoffIso, removedIds);

      if (reaped.length > 0) {
        log.warn('media-job-reap-done', {
          reaped: reaped.length,
          cutoffIso,
          ids: reaped.map((row) => row.id)
        });
      }

      // A dead encoder machine never calls /fail, so the asset would stay
      // `converting` forever — and stay invisible, because the raw upload still
      // plays. Sweep those to `failed` on the same cutoff.
      const hlsReapStartedAtMs = Date.now();
      const strandedEncodes = await reapStuckHlsEncodes(cutoffIso);
      if (strandedEncodes.length > 0) {
        await Promise.all(strandedEncodes.map((row) => cancelReapedHlsEncodeBullMqJob(row.id, hlsReapStartedAtMs)));

        log.warn('hls-encode-reap-done', {
          reaped: strandedEncodes.length,
          cutoffIso,
          assetIds: strandedEncodes.map((row) => row.id)
        });
      }

      const deadLetterCutoffIso = new Date(Date.now() - DEAD_LETTER_ALERT_AFTER_MS).toISOString();
      const unreplayedDeadLetters = await countUnreplayedDeadLetterJobsOlderThan(deadLetterCutoffIso);
      if (unreplayedDeadLetters.length > 0) {
        log.warn('dead-letter-awaiting-replay', { groups: unreplayedDeadLetters });
      }

      return {
        reaped: reaped.length,
        active: active.length,
        waiting: waiting.length,
        blocked: keptRows.length,
        strandedEncodes: strandedEncodes.length
      };
    }

    if (job.name === JOB_NAMES.maintenance.migrationRunReap) {
      const data = ZMigrationRunReapPayload.parse(job.data ?? {});
      const cutoffIso = new Date(Date.now() - data.staleAfterMinutes * 60 * 1_000).toISOString();
      const reaped = await reapStalledMigrationRuns(cutoffIso);
      const reapedLaunches = await reapStalledMigrationLaunches(cutoffIso);

      if (reaped.length > 0 || reapedLaunches.length > 0) {
        log.warn('migration-run-reap-done', {
          reaped: reaped.length,
          cutoffIso,
          ids: reaped.map((run) => run.id),
          launchIds: reapedLaunches.map((run) => run.id)
        });
      }

      return { reaped: reaped.length, reapedLaunches: reapedLaunches.length };
    }

    if (job.name === JOB_NAMES.maintenance.assetStorageCleanup) {
      const data = ZAssetStorageCleanupPayload.parse(job.data ?? {});
      const movedJobId = await enqueueAssetStorageCleanup(data, { jobId: `moved-${job.id}` });
      log.info('asset-storage-cleanup-moved', { assetId: data.assetId, movedJobId });
      return { assetId: data.assetId, movedJobId };
    }

    if (job.name === JOB_NAMES.maintenance.courseRoleReconcile) {
      const data = ZCourseRoleReconcilePayload.parse(job.data ?? {});
      const demoted = await reconcileCourseRolesToOrgRole(data.organizationId, data.profileId);

      if (demoted > 0) {
        log.warn('course-role-reconcile-demoted', {
          organizationId: data.organizationId,
          profileId: data.profileId,
          demoted
        });
      }

      return { demoted };
    }

    if (job.name === JOB_NAMES.maintenance.memberActivityReconcile) {
      const data = ZMemberActivityReconcilePayload.parse(job.data ?? {});
      const updated = await reconcileMemberLastActive(data.lookbackDays);
      log.info('member-activity-reconcile-done', { updated, lookbackDays: data.lookbackDays });
      return { updated };
    }

    if (job.name === JOB_NAMES.maintenance.learningPathProgressSync) {
      const data = ZLearningPathProgressSyncPayload.parse(job.data ?? {});
      const retryFailedMembers = async (profileIds: string[]) => {
        log.warn('learning-path-progress-sync-partial', { pathId: data.pathId, failedProfileIds: profileIds });
        const retryEnqueue = enqueueLearningPathProgressSync(
          { pathId: data.pathId, profileIds },
          { delay: LEARNING_PATH_SYNC_RETRY_DELAY_MS }
        );
        await withQueueDeadline(retryEnqueue, 'learning-path-progress-sync retry enqueue', RETRY_ENQUEUE_DEADLINE_MS);
      };
      const result = await runLearningPathProgressSyncJob(data, retryFailedMembers);
      log.info('learning-path-progress-sync-done', { pathId: data.pathId, ...result });
      return result;
    }

    if (job.name === JOB_NAMES.maintenance.learningPathProgressReconcile) {
      const data = ZLearningPathProgressReconcilePayload.parse(job.data ?? {});
      const result = await reconcileLearningPathProgress(data);
      log.info('learning-path-progress-reconcile-done', { ...data, ...result });
      return result;
    }

    if (job.name === JOB_NAMES.maintenance.scormRetention) {
      const data = ZScormRetentionPayload.parse(job.data ?? {});
      const result = await runScormRetention(data.eventOlderThanDays, data.unpinnedVersionDays);
      log.info('scorm-retention-done', { ...result });
      return result;
    }

    if (job.name === JOB_NAMES.maintenance.analyticsDailyRollup) {
      const data = ZAnalyticsDailyRollupPayload.parse(job.data ?? {});
      const results =
        data.daysAgo === undefined
          ? await runTrackingRollupRecent()
          : [await runTrackingRollupDaily({ daysAgo: data.daysAgo })];

      for (const result of results) {
        log.info('analytics-rollup-done', result);
      }

      return results;
    }

    if (job.name === JOB_NAMES.maintenance.earlyAdopterClaimReminder) {
      const data = ZEarlyAdopterClaimReminderPayload.parse(job.data ?? {});
      const cutoff = new Date(Date.now() - data.remindAfterDays * 86_400 * 1_000).toISOString();
      const due = await listEarlyAdopterClaimsDueForReminder(cutoff, data.batchSize);
      let reminded = 0;

      for (const claim of due) {
        const claimUrl = buildEarlyAdopterClaimUrl(deriveEarlyAdopterClaimToken(claim.polarSubscriptionId));

        await enqueueEmailSend(
          { kind: 'template', template: 'earlyAdopterReminder', to: claim.email, fields: { claimUrl } },
          { idempotencyKey: `early-adopter-reminder:${claim.polarSubscriptionId}` }
        );
        await markEarlyAdopterClaimReminded(claim.id);
        reminded += 1;
      }

      log.info('early-adopter-claim-reminder-done', { due: due.length, reminded });
      return { reminded };
    }

    if (job.name === JOB_NAMES.maintenance.instanceTelemetry) {
      const result = await sendInstanceTelemetry();
      log.info('instance-telemetry-done', result);
      return result;
    }

    if (job.name === JOB_NAMES.maintenance.webhookRetention) {
      const data = ZWebhookRetentionPayload.parse(job.data ?? {});
      const cutoff = new Date(Date.now() - data.olderThanDays * 86_400 * 1_000);
      const deleted = await deleteExpiredWebhookEvents(cutoff);
      log.info('webhook-retention-done', { deleted, cutoff: cutoff.toISOString() });
      return { deleted };
    }

    if (job.name === JOB_NAMES.maintenance.webhookSweep) {
      const webhookIds = await listWebhookIdsWithDueDeliveries();
      await Promise.all(webhookIds.map((webhookId) => enqueueWebhookDelivery({ webhookId })));

      if (webhookIds.length > 0) {
        log.warn('webhook-sweep-requeued', { endpoints: webhookIds.length });
      }

      return { requeued: webhookIds.length };
    }

    if (job.name === JOB_NAMES.maintenance.videoImportReap) {
      const { removed, resumed } = await reapStaleVideoImports();

      if (removed.length > 0 || resumed.length > 0) {
        log.warn('video-import-reap-done', { removed, resumed });
      }

      return { removed: removed.length, resumed: resumed.length };
    }

    throw new Error(`Unknown maintenance job: ${job.name}`);
  },
  { connection, concurrency: 1 }
);

/**
 * BullMQ repeatable scheduler for the media-job reaper and the other 5-minute sweeps. `upsertJobScheduler`
 * is idempotent on the scheduler id, so it's safe to call on every worker
 * boot. Without this, stuck `media_job` rows would never get cleaned up.
 */
const MEDIA_JOB_REAP_INTERVAL_MS = 5 * 60 * 1_000;
const INSTANCE_TELEMETRY_INTERVAL_MS = 7 * 86_400_000;
const ANALYTICS_ROLLUP_CRON_PATTERN = '0 */2 * * *';
// BullMQ requires a dedicated connection per Worker; give the Queue its own
// so the scheduler upsert doesn't piggyback on the worker's blocking client.
const schedulerConnection = createRedisConnection();
const maintenanceQueue = new Queue(QUEUE_NAMES.maintenance, { connection: schedulerConnection });

const mediaHlsQueue = new Queue(QUEUE_NAMES.mediaHls, { connection: schedulerConnection });
const QUEUE_BY_JOB_NAME = buildMediaQueueByJobName(
  (queueName) => new Queue(queueName, { connection: schedulerConnection })
);

function describeOverdueRow(row: StaleMediaJobRow) {
  return {
    mediaJobId: row.id,
    assetId: row.assetId,
    organizationId: row.organizationId,
    status: row.status,
    createdAt: row.createdAt
  };
}

/**
 * Removes a stranded HLS encode's BullMQ job. The encode runs outside the
 * `media_job` flow tree: `enqueueHlsEncode` gives it a
 * deterministic `hls-encode-${assetId}` id specifically so a duplicate enqueue
 * is dropped rather than re-encoding, but that same dedup means a stranded
 * encode's BullMQ job must be removed before any retry (the backfill script
 * included) can actually dispatch a fresh one. A job created after
 * `reapedAtMs` is such a replacement and is never removed.
 */
async function cancelReapedHlsEncodeBullMqJob(assetId: string, reapedAtMs: number): Promise<void> {
  try {
    await removeReapedHlsEncodeJob(mediaHlsQueue, assetId, reapedAtMs);
  } catch (error) {
    log.warn('hls-encode-reap-cancel-failed', { assetId, message: errorMessage(error) });
  }
}

async function registerSchedulers(): Promise<void> {
  try {
    await maintenanceQueue.upsertJobScheduler(
      'media-job-reap-scheduler',
      { every: MEDIA_JOB_REAP_INTERVAL_MS },
      { name: JOB_NAMES.maintenance.mediaJobReap, data: {} }
    );
    log.info('maintenance-scheduler-registered', {
      name: JOB_NAMES.maintenance.mediaJobReap,
      everyMs: MEDIA_JOB_REAP_INTERVAL_MS
    });

    await maintenanceQueue.upsertJobScheduler(
      'migration-run-reap-scheduler',
      { every: MEDIA_JOB_REAP_INTERVAL_MS },
      { name: JOB_NAMES.maintenance.migrationRunReap, data: {} }
    );
    log.info('maintenance-scheduler-registered', {
      name: JOB_NAMES.maintenance.migrationRunReap,
      everyMs: MEDIA_JOB_REAP_INTERVAL_MS
    });

    await maintenanceQueue.upsertJobScheduler(
      'analytics-daily-rollup-scheduler',
      { pattern: ANALYTICS_ROLLUP_CRON_PATTERN },
      { name: JOB_NAMES.maintenance.analyticsDailyRollup, data: {} }
    );
    log.info('analytics-rollup-scheduler-registered', {
      name: JOB_NAMES.maintenance.analyticsDailyRollup,
      pattern: ANALYTICS_ROLLUP_CRON_PATTERN
    });

    await maintenanceQueue.upsertJobScheduler(
      'learning-path-progress-reconcile-scheduler',
      { every: 86_400_000 },
      { name: JOB_NAMES.maintenance.learningPathProgressReconcile, data: {} }
    );
    log.info('learning-path-progress-reconcile-scheduler-registered', {
      name: JOB_NAMES.maintenance.learningPathProgressReconcile,
      everyMs: 86_400_000
    });

    await maintenanceQueue.upsertJobScheduler(
      'member-activity-reconcile-scheduler',
      { every: 86_400_000 },
      { name: JOB_NAMES.maintenance.memberActivityReconcile, data: {} }
    );
    log.info('member-activity-reconcile-scheduler-registered', {
      name: JOB_NAMES.maintenance.memberActivityReconcile,
      everyMs: 86_400_000
    });

    await maintenanceQueue.upsertJobScheduler(
      'lesson-version-retention-scheduler',
      { every: 86_400_000 },
      { name: JOB_NAMES.maintenance.lessonVersionRetention, data: {} }
    );
    log.info('lesson-version-retention-scheduler-registered', {
      name: JOB_NAMES.maintenance.lessonVersionRetention,
      everyMs: 86_400_000
    });

    await maintenanceQueue.upsertJobScheduler(
      'early-adopter-claim-reminder-scheduler',
      { every: 86_400_000 },
      { name: JOB_NAMES.maintenance.earlyAdopterClaimReminder, data: {} }
    );
    log.info('early-adopter-claim-reminder-scheduler-registered', {
      name: JOB_NAMES.maintenance.earlyAdopterClaimReminder,
      everyMs: 86_400_000
    });

    // BullMQ runs a new `every` scheduler immediately, then keeps its slot across restarts,
    // so the first run is the instance's first_start ping and later runs are weekly.
    // Retries cover a first run that lands before the api has applied migrations.
    await maintenanceQueue.upsertJobScheduler(
      'instance-telemetry-scheduler',
      { every: INSTANCE_TELEMETRY_INTERVAL_MS },
      {
        name: JOB_NAMES.maintenance.instanceTelemetry,
        data: {},
        opts: { attempts: 6, backoff: { type: 'exponential', delay: 60_000 } }
      }
    );
    log.info('instance-telemetry-scheduler-registered', {
      name: JOB_NAMES.maintenance.instanceTelemetry,
      everyMs: INSTANCE_TELEMETRY_INTERVAL_MS
    });

    await maintenanceQueue.upsertJobScheduler(
      'webhook-retention-scheduler',
      { every: 86_400_000 },
      { name: JOB_NAMES.maintenance.webhookRetention, data: {} }
    );
    log.info('webhook-retention-scheduler-registered', {
      name: JOB_NAMES.maintenance.webhookRetention,
      everyMs: 86_400_000
    });

    await maintenanceQueue.upsertJobScheduler(
      'webhook-sweep-scheduler',
      { every: MEDIA_JOB_REAP_INTERVAL_MS },
      { name: JOB_NAMES.maintenance.webhookSweep, data: {} }
    );
    log.info('webhook-sweep-scheduler-registered', {
      name: JOB_NAMES.maintenance.webhookSweep,
      everyMs: MEDIA_JOB_REAP_INTERVAL_MS
    });

    await maintenanceQueue.upsertJobScheduler(
      'video-import-reap-scheduler',
      { every: MEDIA_JOB_REAP_INTERVAL_MS },
      { name: JOB_NAMES.maintenance.videoImportReap, data: {} }
    );
    log.info('video-import-reap-scheduler-registered', {
      name: JOB_NAMES.maintenance.videoImportReap,
      everyMs: MEDIA_JOB_REAP_INTERVAL_MS
    });

    await maintenanceQueue.upsertJobScheduler(
      'scorm-retention-scheduler',
      { every: 86_400_000 },
      { name: JOB_NAMES.maintenance.scormRetention, data: {} }
    );
    log.info('scorm-retention-scheduler-registered', {
      name: JOB_NAMES.maintenance.scormRetention,
      everyMs: 86_400_000
    });
  } catch (err) {
    log.error('maintenance-scheduler-register-failed', { error: errorMessage(err) });
  }
}

void registerSchedulers();

worker.on('ready', () => log.info('maintenance-worker-ready'));
worker.on('failed', async (job, err) => {
  log.error('maintenance-job-failed', { jobName: job?.name, error: errorMessage(err) });

  const isAssetJob =
    job?.name === JOB_NAMES.maintenance.admitMediaJob || job?.name === JOB_NAMES.maintenance.assetStorageCleanup;
  if (!job || !isAssetJob) return;

  const isFinalAttempt = job.attemptsMade >= (job.opts.attempts ?? 1);
  if (!isFinalAttempt) return;

  const data = job.data as Pick<TAdmitMediaJobPayload, 'organizationId'>;
  await recordDeadLetterJob({
    organizationId: data.organizationId,
    domain: 'media',
    runId: null,
    queueName: QUEUE_NAMES.maintenance,
    jobName: job.name,
    bullmqJobId: job.id ?? null,
    payload: job.data as Record<string, unknown>,
    error: { code: 'WORKER_EXHAUSTED_RETRIES', message: errorMessage(err), stack: err.stack },
    attempts: job.attemptsMade
  });
});
worker.on('error', (err) => log.error('maintenance-worker-error', { error: errorMessage(err) }));

registerWorkerShutdown('maintenance', async () => {
  log.info('maintenance-worker-shutdown');
  await worker.close();
  await maintenanceQueue.close();
  await Promise.all([...new Set(QUEUE_BY_JOB_NAME.values())].map((queue) => queue.close()));
  await mediaHlsQueue.close();
  await schedulerConnection.quit();
  await connection.quit();
});

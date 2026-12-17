import './../bootstrap';

import { restartMediaJob } from '@cio/core/services/jobs/media-jobs';
import {
  listFailedMediaJobsForAudit,
  markReapedMediaJobsCompleted,
  type FailedMediaJobAuditRow
} from '@cio/db/queries';
import { closeAllQueues, getQueue } from '@cio/jobs';

import { errorMessage } from '../utils/cancel';
import { log } from '../utils/logger';
import { buildMediaQueueByJobName } from '../utils/media-queues';
import { partitionStaleMediaJobs } from '../utils/reap-bullmq';
import {
  RECONCILE_BUCKETS,
  classifyFailedMediaJob,
  completedStageFor,
  type ReconcileBucket
} from '../utils/reconcile-media-jobs';

/**
 * One-off audit of `failed` media_job rows the reaper failed while their
 * BullMQ jobs were still running. Not a worker. Run it once without flags to
 * print the breakdown; nothing is written. Rows still live in BullMQ are never
 * touched: run the audit again after they finish.
 *
 * To act on the breakdown, pass `--apply` with the counts it printed, which
 * must still match: `finished` rows are marked `completed`, `requeue` rows get
 * a fresh run through the original start function.
 *
 * Usage:
 *   node dist/scripts/reconcile-reaped-media-jobs.js [--org=<id>] [--day=YYYY-MM-DD]
 *   node dist/scripts/reconcile-reaped-media-jobs.js --apply --expect-finished=<n> --expect-requeue=<n>
 */

const DEFAULT_ORGANIZATION_ID = '106bd18a-9466-4ae8-ae1c-7f4c91427779';
const DEFAULT_DAY = '2026-12-14';
const REQUEUE_BATCH_SIZE = 5;
const DELAY_BETWEEN_BATCHES_MS = 10_000;

function readFlag(name: string): string | undefined {
  const prefix = `--${name}=`;

  return process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

function readCountFlag(name: string): number | null {
  const raw = readFlag(name);
  if (raw === undefined || !/^\d+$/.test(raw)) return null;

  return Number(raw);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }

  return chunks;
}

async function bucketRows(rows: FailedMediaJobAuditRow[]): Promise<Map<ReconcileBucket, FailedMediaJobAuditRow[]>> {
  const queueByJobName = buildMediaQueueByJobName(getQueue);
  const { active, waiting } = await partitionStaleMediaJobs(rows, queueByJobName);
  const liveIds = new Set([...active, ...waiting].map((row) => row.id));

  const buckets = new Map<ReconcileBucket, FailedMediaJobAuditRow[]>(RECONCILE_BUCKETS.map((bucket) => [bucket, []]));
  for (const row of rows) {
    const bucket = classifyFailedMediaJob(row, liveIds.has(row.id));
    buckets.get(bucket)?.push(row);
  }

  return buckets;
}

async function markFinished(rows: FailedMediaJobAuditRow[]): Promise<number> {
  const idsByStage = new Map<string, string[]>();
  for (const row of rows) {
    const stage = completedStageFor(row);
    idsByStage.set(stage, [...(idsByStage.get(stage) ?? []), row.id]);
  }

  let corrected = 0;
  for (const [stage, ids] of idsByStage) {
    const updated = await markReapedMediaJobsCompleted(ids, stage);
    corrected += updated.length;
  }

  return corrected;
}

async function requeue(
  rows: FailedMediaJobAuditRow[],
  organizationId: string
): Promise<{ ok: number; failed: number }> {
  let ok = 0;
  let failed = 0;
  const batches = chunk(rows, REQUEUE_BATCH_SIZE);

  for (const [batchIndex, batch] of batches.entries()) {
    const results = await Promise.allSettled(
      batch.map((row) =>
        restartMediaJob({
          organizationId,
          assetId: row.assetId,
          kind: row.kind,
          jobIds: row.jobIds,
          triggeredByProfileId: row.triggeredByProfileId
        })
      )
    );

    for (const [index, result] of results.entries()) {
      const row = batch[index];
      if (result.status === 'fulfilled') {
        ok += 1;
        log.info('reconcile-requeued', { mediaJobId: row.id, assetId: row.assetId, newMediaJobId: result.value.id });
      } else {
        failed += 1;
        log.error('reconcile-requeue-failed', {
          mediaJobId: row.id,
          assetId: row.assetId,
          error: errorMessage(result.reason)
        });
      }
    }

    if (batchIndex < batches.length - 1) {
      await sleep(DELAY_BETWEEN_BATCHES_MS);
    }
  }

  return { ok, failed };
}

async function main(): Promise<number> {
  const organizationId = readFlag('org') ?? DEFAULT_ORGANIZATION_ID;
  const day = readFlag('day') ?? DEFAULT_DAY;
  const createdFrom = new Date(`${day}T00:00:00.000Z`);
  const createdBefore = new Date(createdFrom.getTime() + 86_400_000);

  const rows = await listFailedMediaJobsForAudit({
    organizationId,
    createdFromIso: createdFrom.toISOString(),
    createdBeforeIso: createdBefore.toISOString()
  });
  const buckets = await bucketRows(rows);
  const finished = buckets.get('finished') ?? [];
  const toRequeue = buckets.get('requeue') ?? [];

  log.info('reconcile-breakdown', {
    organizationId,
    day,
    total: rows.length,
    counts: Object.fromEntries([...buckets].map(([bucket, bucketRowsList]) => [bucket, bucketRowsList.length])),
    ids: Object.fromEntries(
      [...buckets].map(([bucket, bucketRowsList]) => [bucket, bucketRowsList.map((row) => row.id)])
    )
  });

  if (!process.argv.includes('--apply')) {
    log.info('reconcile-dry-run', { next: 'rerun with --apply --expect-finished=<n> --expect-requeue=<n>' });
    return 0;
  }

  const expectedFinished = readCountFlag('expect-finished');
  const expectedRequeue = readCountFlag('expect-requeue');
  if (expectedFinished !== finished.length || expectedRequeue !== toRequeue.length) {
    log.error('reconcile-apply-refused', {
      reason: 'counts differ from the reviewed breakdown',
      expectedFinished,
      expectedRequeue,
      finished: finished.length,
      requeue: toRequeue.length
    });
    return 1;
  }

  const corrected = await markFinished(finished);
  log.info('reconcile-marked-completed', { corrected, expected: finished.length });

  const requeued = await requeue(toRequeue, organizationId);
  log.info('reconcile-done', { corrected, requeued: requeued.ok, requeueFailed: requeued.failed });

  return requeued.failed > 0 ? 1 : 0;
}

main()
  .then(async (exitCode) => {
    await closeAllQueues();
    process.exit(exitCode);
  })
  .catch(async (error) => {
    log.error('reconcile-crashed', { error: errorMessage(error) });
    await closeAllQueues();
    process.exit(1);
  });

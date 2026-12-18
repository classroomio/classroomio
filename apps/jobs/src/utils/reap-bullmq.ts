import type { StaleMediaJobRow } from '@cio/db/queries';

interface BullJobHandle {
  timestamp: number;
  getState(): Promise<string>;
  remove(): Promise<void>;
}

export interface BullQueueHandle {
  getJob(jobId: string): Promise<BullJobHandle | undefined | null>;
}

const WAITING_STATES = new Set(['waiting', 'delayed', 'prioritized']);

async function isWaitingInQueue(queue: BullQueueHandle, bullJobId: string): Promise<boolean> {
  const bullJob = await queue.getJob(bullJobId);
  if (!bullJob) return false;

  return WAITING_STATES.has(await bullJob.getState());
}

/**
 * Splits stale `media_job` rows into those that are still legitimately waiting
 * in BullMQ (queued behind worker limits, not crashed) and those that are stuck.
 * A parent parked in `waiting-children` is not evidence of health: its active child may be hung, so only a step that has not started counts. A lookup that throws counts as waiting, so an unreachable queue never causes
 * work it could not inspect to be discarded.
 */
export async function partitionStaleMediaJobs(
  rows: StaleMediaJobRow[],
  queueByJobName: Map<string, BullQueueHandle>
): Promise<{ waiting: StaleMediaJobRow[]; stuck: StaleMediaJobRow[] }> {
  const waiting: StaleMediaJobRow[] = [];
  const stuck: StaleMediaJobRow[] = [];

  for (const row of rows) {
    const entries = Object.entries(row.jobIds ?? {});
    const checks = await Promise.all(
      entries.map(async ([jobName, bullJobId]) => {
        const queue = queueByJobName.get(jobName);
        if (!queue || !bullJobId) return false;

        return isWaitingInQueue(queue, bullJobId).catch(() => true);
      })
    );

    (checks.some(Boolean) ? waiting : stuck).push(row);
  }

  return { waiting, stuck };
}

/**
 * Removes the `hls-encode-${assetId}` BullMQ job only when it predates the
 * moment its asset was marked failed. A job created afterwards is a replacement
 * dispatched by a retry or backfill, and belongs to a live attempt.
 */
export async function removeReapedHlsEncodeJob(
  queue: BullQueueHandle,
  assetId: string,
  reapedAtMs: number
): Promise<boolean> {
  const bullJob = await queue.getJob(`hls-encode-${assetId}`);
  if (!bullJob || bullJob.timestamp > reapedAtMs) return false;

  await bullJob.remove();

  return true;
}

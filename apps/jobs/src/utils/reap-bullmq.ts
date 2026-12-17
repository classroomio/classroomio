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
const ACTIVE_STATE = 'active';

type StepLiveness = 'active' | 'waiting' | 'dead';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function stepLiveness(queue: BullQueueHandle, bullJobId: string): Promise<StepLiveness> {
  const bullJob = await queue.getJob(bullJobId);
  if (!bullJob) return 'dead';

  const state = await bullJob.getState();
  if (state === ACTIVE_STATE) return 'active';

  return WAITING_STATES.has(state) ? 'waiting' : 'dead';
}

function rowSteps(row: Pick<StaleMediaJobRow, 'jobIds'>, queueByJobName: Map<string, BullQueueHandle>) {
  return Object.entries(row.jobIds ?? {}).flatMap(([jobName, bullJobId]) => {
    const queue = queueByJobName.get(jobName);
    if (!queue || !bullJobId) return [];

    return [{ jobName, bullJobId, queue }];
  });
}

/**
 * Splits stale `media_job` rows by what BullMQ says about their steps: `active`
 * when a worker holds one of them right now, `waiting` when one is queued behind
 * worker limits, otherwise `stuck`. A parent parked in `waiting-children` is not
 * evidence of health: its child is the step that counts. A lookup that throws
 * counts as waiting, so an unreachable queue never causes work it could not
 * inspect to be discarded.
 */
export async function partitionStaleMediaJobs<Row extends Pick<StaleMediaJobRow, 'jobIds'>>(
  rows: Row[],
  queueByJobName: Map<string, BullQueueHandle>
): Promise<{ active: Row[]; waiting: Row[]; stuck: Row[] }> {
  const active: Row[] = [];
  const waiting: Row[] = [];
  const stuck: Row[] = [];

  for (const row of rows) {
    const liveness = await Promise.all(
      rowSteps(row, queueByJobName).map(({ queue, bullJobId }) =>
        stepLiveness(queue, bullJobId).catch((): StepLiveness => 'waiting')
      )
    );

    if (liveness.includes('active')) {
      active.push(row);
    } else if (liveness.includes('waiting')) {
      waiting.push(row);
    } else {
      stuck.push(row);
    }
  }

  return { active, waiting, stuck };
}

export type RemoveMediaJobStepsResult =
  | { outcome: 'removed' }
  | { outcome: 'blocked'; liveSteps: Array<{ jobName: string; bullJobId: string; state: string }> }
  | { outcome: 'failed'; failures: Array<{ jobName: string; bullJobId: string; message: string }> };

/**
 * Removes every BullMQ job of a stuck `media_job` row, or none. When any step
 * turned live since the row was classified, nothing is removed and the live
 * steps are returned, so the caller can leave the row alone instead of failing
 * work a worker is doing. A removal that throws is returned as `failed`.
 */
export async function removeStuckMediaJobSteps(
  row: Pick<StaleMediaJobRow, 'jobIds'>,
  queueByJobName: Map<string, BullQueueHandle>
): Promise<RemoveMediaJobStepsResult> {
  const steps = rowSteps(row, queueByJobName);

  let inspected: Array<{ jobName: string; bullJobId: string; job: BullJobHandle | null; state: string }>;
  try {
    inspected = await Promise.all(
      steps.map(async ({ jobName, bullJobId, queue }) => {
        const job = (await queue.getJob(bullJobId)) ?? null;
        const state = job ? await job.getState() : 'missing';

        return { jobName, bullJobId, job, state };
      })
    );
  } catch (error) {
    return { outcome: 'failed', failures: [{ jobName: '*', bullJobId: '*', message: errorMessage(error) }] };
  }

  const liveSteps = inspected
    .filter(({ state }) => state === ACTIVE_STATE || WAITING_STATES.has(state))
    .map(({ jobName, bullJobId, state }) => ({ jobName, bullJobId, state }));
  if (liveSteps.length > 0) {
    return { outcome: 'blocked', liveSteps };
  }

  const failures: Array<{ jobName: string; bullJobId: string; message: string }> = [];
  await Promise.all(
    inspected.map(async ({ jobName, bullJobId, job }) => {
      try {
        await job?.remove();
      } catch (error) {
        failures.push({ jobName, bullJobId, message: errorMessage(error) });
      }
    })
  );

  return failures.length > 0 ? { outcome: 'failed', failures } : { outcome: 'removed' };
}

/**
 * Rows created before `createdBeforeMs`: live rows that have been queued or
 * running for longer than any healthy run takes.
 */
export function overdueRows<Row extends Pick<StaleMediaJobRow, 'createdAt'>>(
  rows: Row[],
  createdBeforeMs: number
): Row[] {
  return rows.filter((row) => Date.parse(row.createdAt) < createdBeforeMs);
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

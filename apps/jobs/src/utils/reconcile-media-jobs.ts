import { STUCK_AFTER_RESTART_CODE, type FailedMediaJobAuditRow } from '@cio/db/queries';

export const RECONCILE_BUCKETS = ['not-reaped', 'live', 'finished', 'superseded', 'unsupported', 'requeue'] as const;

export type ReconcileBucket = (typeof RECONCILE_BUCKETS)[number];

type AuditRow = Pick<FailedMediaJobAuditRow, 'kind' | 'jobIds' | 'errorCode' | 'completedStepKeys' | 'newerRunId'>;

function plannedSteps(row: Pick<AuditRow, 'jobIds'>): string[] {
  return Object.keys(row.jobIds ?? {});
}

/**
 * Decides what to do with a `failed` media_job row. Rows the reaper did not
 * fail, or whose BullMQ steps are still live, are left alone. A row whose
 * ledger shows every planned step completed is `finished` and only needs its
 * status corrected. A row with a newer queued, running or completed run is
 * `superseded`. Everything else the reaper failed is safe to `requeue`, except
 * captions runs, which are `unsupported`.
 */
export function classifyFailedMediaJob(row: AuditRow, isLiveInBullMq: boolean): ReconcileBucket {
  if (row.errorCode !== STUCK_AFTER_RESTART_CODE) return 'not-reaped';
  if (isLiveInBullMq) return 'live';

  const steps = plannedSteps(row);
  if (steps.length > 0 && steps.every((step) => row.completedStepKeys.includes(step))) return 'finished';
  if (row.newerRunId) return 'superseded';
  if (row.kind === 'captions') return 'unsupported';

  return 'requeue';
}

/** The stage a run of this shape ends on when it completes normally. */
export function completedStageFor(row: Pick<AuditRow, 'jobIds'>): string {
  return plannedSteps(row).includes('transcribe-audio') ? 'done' : 'thumbnailed';
}

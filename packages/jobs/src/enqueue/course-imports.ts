import { JOB_NAMES, QUEUE_NAMES } from '../queues/names';
import { QUEUE_DEFAULTS } from '../queues/defaults';
import { getQueue } from '../queues/factories';
import type { TMigrationLaunchPayload, TMigrationRunPayload } from '../payloads/course-imports';

/** Queues a migration run once: a second call while the job exists is a no-op. */
export async function enqueueMigrationRun(input: TMigrationRunPayload): Promise<{ jobId: string }> {
  const job = await getQueue(QUEUE_NAMES.courseImports).add(JOB_NAMES.courseImports.runMigration, input, {
    ...QUEUE_DEFAULTS[QUEUE_NAMES.courseImports],
    jobId: `migration-run-${input.runId}`
  });

  return { jobId: job.id ?? '' };
}

/** Queues one launch of a run; the job id is the launch id, so a retried request cannot queue it twice. */
export async function enqueueMigrationLaunch(input: TMigrationLaunchPayload): Promise<{ jobId: string }> {
  const job = await getQueue(QUEUE_NAMES.courseImports).add(JOB_NAMES.courseImports.launchMigration, input, {
    ...QUEUE_DEFAULTS[QUEUE_NAMES.courseImports],
    jobId: `migration-launch-${input.launchId}`
  });

  return { jobId: job.id ?? '' };
}

/** Queues the analysis of an uploaded file once per run. */
export async function enqueueMigrationAnalysis(input: TMigrationRunPayload): Promise<{ jobId: string }> {
  const job = await getQueue(QUEUE_NAMES.courseImports).add(JOB_NAMES.courseImports.analyzeMigration, input, {
    ...QUEUE_DEFAULTS[QUEUE_NAMES.courseImports],
    jobId: `migration-analysis-${input.runId}`
  });

  return { jobId: job.id ?? '' };
}

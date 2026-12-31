import { JOB_NAMES, QUEUE_NAMES } from '../queues/names';
import { QUEUE_DEFAULTS } from '../queues/defaults';
import { getQueue } from '../queues/factories';
import type { TMigrationLaunchPayload, TMigrationRunPayload } from '../payloads/course-imports';

const migrationRunJobId = (runId: string) => `migration-run-${runId}`;
const migrationAnalysisJobId = (runId: string) => `migration-analysis-${runId}`;

/** The BullMQ state of the job that moves a QUEUED or ANALYZING run on, or null when that job no longer exists. */
export async function getMigrationJobState(runId: string, status: 'QUEUED' | 'ANALYZING'): Promise<string | null> {
  const jobId = status === 'QUEUED' ? migrationRunJobId(runId) : migrationAnalysisJobId(runId);
  const job = await getQueue(QUEUE_NAMES.courseImports).getJob(jobId);

  return job ? job.getState() : null;
}

/** Queues a migration run once: a second call while the job exists is a no-op. */
export async function enqueueMigrationRun(input: TMigrationRunPayload): Promise<{ jobId: string }> {
  const job = await getQueue(QUEUE_NAMES.courseImports).add(JOB_NAMES.courseImports.runMigration, input, {
    ...QUEUE_DEFAULTS[QUEUE_NAMES.courseImports],
    jobId: migrationRunJobId(input.runId)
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
    jobId: migrationAnalysisJobId(input.runId)
  });

  return { jobId: job.id ?? '' };
}

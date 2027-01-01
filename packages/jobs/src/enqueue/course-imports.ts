import { JOB_NAMES, QUEUE_NAMES } from '../queues/names';
import { QUEUE_DEFAULTS } from '../queues/defaults';
import { getQueue } from '../queues/factories';
import type { TMigrationLaunchPayload, TMigrationRunPayload } from '../payloads/course-imports';

const migrationRunJobId = (runId: string) => `migration-run-${runId}`;
const migrationAnalysisJobId = (runId: string) => `migration-analysis-${runId}`;

const migrationLaunchJobId = (launchId: string) => `migration-launch-${launchId}`;

async function getCourseImportsJobState(jobId: string): Promise<string | null> {
  const job = await getQueue(QUEUE_NAMES.courseImports).getJob(jobId);

  return job ? job.getState() : null;
}

/** The BullMQ state of the job that moves an unfinished run on, or null when that job no longer exists. */
export async function getMigrationJobState(
  runId: string,
  status: 'QUEUED' | 'RUNNING' | 'ANALYZING'
): Promise<string | null> {
  return getCourseImportsJobState(status === 'ANALYZING' ? migrationAnalysisJobId(runId) : migrationRunJobId(runId));
}

/** The BullMQ state of a launch's job, or null when that job no longer exists. */
export async function getMigrationLaunchJobState(launchId: string): Promise<string | null> {
  return getCourseImportsJobState(migrationLaunchJobId(launchId));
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
    jobId: migrationLaunchJobId(input.launchId)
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

import { JOB_NAMES, QUEUE_NAMES } from '../queues/names';
import { QUEUE_DEFAULTS } from '../queues/defaults';
import { getQueue } from '../queues/factories';
import type { TCourseMergeRevertPayload, TCourseMergeRunPayload } from '../payloads/course-merge';

/** Queues a merge run. The job id is the merge id, so a merge is never queued twice. */
export async function enqueueCourseMergeRun(payload: TCourseMergeRunPayload): Promise<string | undefined> {
  const job = await getQueue(QUEUE_NAMES.courseMerge).add(JOB_NAMES.courseMerge.run, payload, {
    ...QUEUE_DEFAULTS[QUEUE_NAMES.courseMerge],
    jobId: `run-${payload.mergeId}`
  });

  return job.id;
}

/** Queues an undo. The job id is the merge id, so two clicks start one undo. */
export async function enqueueCourseMergeRevert(payload: TCourseMergeRevertPayload): Promise<string | undefined> {
  const job = await getQueue(QUEUE_NAMES.courseMerge).add(JOB_NAMES.courseMerge.revert, payload, {
    ...QUEUE_DEFAULTS[QUEUE_NAMES.courseMerge],
    jobId: `revert-${payload.mergeId}`
  });

  return job.id;
}

import { JOB_NAMES, QUEUE_NAMES } from '../queues/names';
import { QUEUE_DEFAULTS } from '../queues/defaults';
import { getQueue } from '../queues/factories';
import type { TKbSourceSyncPayload } from '../payloads/kb-sources';

/**
 * Enqueue an import or sync run for a knowledge base source. The jobId is the run id,
 * so enqueuing the same run twice is a no-op.
 */
export async function enqueueKbSourceSync(payload: TKbSourceSyncPayload): Promise<void> {
  await getQueue(QUEUE_NAMES.kbSources).add(JOB_NAMES.kbSources.syncSource, payload, {
    ...QUEUE_DEFAULTS[QUEUE_NAMES.kbSources],
    jobId: `kb-source-run-${payload.runId}`
  });
}

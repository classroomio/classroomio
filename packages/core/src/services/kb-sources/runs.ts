import {
  createKbSourceRun,
  failStaleKbSourceRuns,
  listDueKbSources,
  updateKbSource,
  updateKbSourceRun
} from '@cio/db/queries/kb';
import type { TKbSourceRun } from '@cio/db/types';
import { enqueueKbSourceSync } from '@cio/jobs';

const STALE_RUN_MS = 3 * 60 * 60 * 1000;

/**
 * Queues an import or sync for a source and hands it to the worker.
 * @returns the run, or null when the source already has one queued or running.
 */
export async function queueKbSourceRun(input: {
  sourceId: string;
  organizationId: string;
  kind: TKbSourceRun['kind'];
  trigger: TKbSourceRun['trigger'];
  triggeredBy: string | null;
}): Promise<TKbSourceRun | null> {
  const run = await createKbSourceRun({
    sourceId: input.sourceId,
    kind: input.kind,
    trigger: input.trigger,
    triggeredBy: input.triggeredBy
  });
  if (!run) return null;

  try {
    await enqueueKbSourceSync({ runId: run.id, sourceId: input.sourceId, organizationId: input.organizationId });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not queue the sync';
    await updateKbSourceRun(run.id, { status: 'failed', error: message, finishedAt: new Date().toISOString() });
    throw error;
  }

  await updateKbSource(input.sourceId, { status: input.kind === 'import' ? 'importing' : 'syncing' });

  return run;
}

/**
 * Releases runs a crashed worker left behind, then queues a scheduled sync for every source that is due.
 * @returns how many runs were queued.
 */
export async function queueDueKbSourceRuns(now = new Date()): Promise<number> {
  const staleSourceIds = await failStaleKbSourceRuns(new Date(now.getTime() - STALE_RUN_MS).toISOString());
  for (const sourceId of staleSourceIds) {
    await updateKbSource(sourceId, { status: 'error', lastError: 'The sync stopped before finishing' });
  }

  const due = await listDueKbSources(now.toISOString());
  let queued = 0;
  for (const source of due) {
    const run = await queueKbSourceRun({
      sourceId: source.id,
      organizationId: source.organizationId,
      kind: 'sync',
      trigger: 'schedule',
      triggeredBy: null
    });
    if (run) queued += 1;
  }

  return queued;
}

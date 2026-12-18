import * as schema from '@db/schema';

import { and, desc, eq, gte, inArray, lt, sql } from '@db/drizzle';
import { db, type DbOrTxClient } from '@db/drizzle';
import type { TJobStatus, TMediaJob, TNewMediaJob } from '@db/types';

/**
 * Pure DB queries for `media_job`. Routes/services compose these and never
 * call drizzle directly. Catch blocks log the original error so failures are
 * traceable from API logs.
 */

export interface UpdateMediaJobInput {
  status?: TJobStatus;
  stage?: string | null;
  progressPercent?: number | null;
  rootJobId?: string | null;
  jobIds?: Record<string, string>;
  attempt?: number;
  costCents?: number;
  cancelRequestedAt?: string | null;
  result?: Record<string, unknown> | null;
  error?: { code: string; message: string; details?: unknown } | null;
  warnings?: string[];
}

export async function createMediaJob(values: TNewMediaJob, dbClient: DbOrTxClient = db): Promise<TMediaJob> {
  try {
    const [created] = await dbClient.insert(schema.mediaJob).values(values).returning();
    if (!created) {
      throw new Error('Insert returned no row');
    }

    return created;
  } catch (error) {
    console.error('createMediaJob error:', error);
    throw new Error('Failed to create media job');
  }
}

/**
 * Holds a transaction-scoped lock on an asset's media jobs, so callers that check for an active job and then
 * create one are serialized per asset. Released when `dbClient`'s transaction ends.
 */
export async function lockAssetMediaJobs(assetId: string, dbClient: DbOrTxClient): Promise<void> {
  try {
    await dbClient.execute(sql`select pg_advisory_xact_lock(hashtextextended(${assetId}, 0))`);
  } catch (error) {
    console.error('lockAssetMediaJobs error:', error);
    throw new Error('Failed to lock asset media jobs');
  }
}

export async function getMediaJobById(jobId: string, orgId?: string): Promise<TMediaJob | null> {
  try {
    const conditions = [eq(schema.mediaJob.id, jobId)];
    if (orgId) {
      conditions.push(eq(schema.mediaJob.organizationId, orgId));
    }

    const [row] = await db
      .select()
      .from(schema.mediaJob)
      .where(and(...conditions))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getMediaJobById error:', error);
    throw new Error('Failed to get media job by id');
  }
}

export async function listMediaJobsByIds(jobIds: string[], orgId?: string): Promise<TMediaJob[]> {
  try {
    if (jobIds.length === 0) return [];

    const conditions = [inArray(schema.mediaJob.id, jobIds)];
    if (orgId) {
      conditions.push(eq(schema.mediaJob.organizationId, orgId));
    }

    return await db
      .select()
      .from(schema.mediaJob)
      .where(and(...conditions));
  } catch (error) {
    console.error('listMediaJobsByIds error:', error);
    throw new Error('Failed to list media jobs by ids');
  }
}

export async function listLatestMediaJobsByAsset(
  assetId: string,
  orgId: string,
  dbClient: DbOrTxClient = db
): Promise<TMediaJob[]> {
  try {
    return await dbClient
      .select()
      .from(schema.mediaJob)
      .where(and(eq(schema.mediaJob.assetId, assetId), eq(schema.mediaJob.organizationId, orgId)))
      .orderBy(desc(schema.mediaJob.createdAt));
  } catch (error) {
    console.error('listLatestMediaJobsByAsset error:', error);
    throw new Error('Failed to list latest media jobs for asset');
  }
}

export async function updateMediaJob(
  jobId: string,
  patch: UpdateMediaJobInput,
  dbClient: DbOrTxClient = db
): Promise<TMediaJob | null> {
  // A completion write that doesn't say otherwise must clear any error left by
  // an earlier attempt or a reap that raced this same run — otherwise a job
  // that completes right after being reaped keeps showing the reaper's stale
  // STUCK_AFTER_RESTART error despite having succeeded.
  const errorPatch = patch.status === 'completed' && patch.error === undefined ? { error: null } : {};

  try {
    const [updated] = await dbClient
      .update(schema.mediaJob)
      .set({ ...patch, ...errorPatch, updatedAt: new Date().toISOString() })
      .where(eq(schema.mediaJob.id, jobId))
      .returning();

    return updated ?? null;
  } catch (error) {
    console.error('updateMediaJob error:', error);
    throw new Error('Failed to update media job');
  }
}

const STALE_ACTIVE_ROW_COLUMNS = {
  id: schema.mediaJob.id,
  organizationId: schema.mediaJob.organizationId,
  assetId: schema.mediaJob.assetId,
  status: schema.mediaJob.status,
  rootJobId: schema.mediaJob.rootJobId,
  jobIds: schema.mediaJob.jobIds,
  createdAt: schema.mediaJob.createdAt
};

export type StaleMediaJobRow = Pick<
  TMediaJob,
  'id' | 'organizationId' | 'assetId' | 'status' | 'rootJobId' | 'jobIds' | 'createdAt'
>;

export const STUCK_AFTER_RESTART_CODE = 'STUCK_AFTER_RESTART';

/**
 * `queued` / `running` media_job rows untouched since `staleBeforeIso`: the
 * candidates for reaping, before anyone has checked what BullMQ thinks of them.
 */
export async function listStaleMediaJobs(
  staleBeforeIso: string,
  dbClient: DbOrTxClient = db
): Promise<StaleMediaJobRow[]> {
  try {
    return await dbClient
      .select(STALE_ACTIVE_ROW_COLUMNS)
      .from(schema.mediaJob)
      .where(
        and(inArray(schema.mediaJob.status, ['queued', 'running']), lt(schema.mediaJob.updatedAt, staleBeforeIso))
      );
  } catch (error) {
    console.error('listStaleMediaJobs error:', error);
    throw new Error('Failed to list stale media jobs');
  }
}

/**
 * Refresh `updatedAt` on rows that are stale in Postgres but still legitimately
 * waiting in BullMQ, so the next sweep does not mistake queue time for a crash.
 */
export async function touchMediaJobs(jobIds: string[], dbClient: DbOrTxClient = db): Promise<void> {
  if (jobIds.length === 0) return;

  try {
    await dbClient
      .update(schema.mediaJob)
      .set({ updatedAt: new Date().toISOString() })
      .where(and(inArray(schema.mediaJob.id, jobIds), inArray(schema.mediaJob.status, ['queued', 'running'])));
  } catch (error) {
    console.error('touchMediaJobs error:', error);
    throw new Error('Failed to touch media jobs');
  }
}

/**
 * Flip `queued` / `running` media_job rows untouched since `staleBeforeIso` to
 * `failed`. These belong to crashed workers, Redis-less runs, or BullMQ jobs
 * that vanished — without this sweep the active-job guard would keep blocking
 * new runs forever. Pass `onlyIds` to restrict the sweep to rows the caller has
 * already confirmed are really stuck.
 *
 * Returns the rows that were updated so callers can log or dead-letter them.
 */
export async function reapStuckMediaJobs(
  staleBeforeIso: string,
  onlyIds?: string[],
  dbClient: DbOrTxClient = db
): Promise<StaleMediaJobRow[]> {
  if (onlyIds && onlyIds.length === 0) return [];

  try {
    const conditions = [
      inArray(schema.mediaJob.status, ['queued', 'running']),
      lt(schema.mediaJob.updatedAt, staleBeforeIso)
    ];
    if (onlyIds) {
      conditions.push(inArray(schema.mediaJob.id, onlyIds));
    }

    return await dbClient
      .update(schema.mediaJob)
      .set({
        status: 'failed',
        stage: 'failed',
        error: { code: STUCK_AFTER_RESTART_CODE, message: 'No worker progress within the stale window' },
        updatedAt: new Date().toISOString()
      })
      .where(and(...conditions))
      .returning(STALE_ACTIVE_ROW_COLUMNS);
  } catch (error) {
    console.error('reapStuckMediaJobs error:', error);
    throw new Error('Failed to reap stuck media jobs');
  }
}

export interface FailedMediaJobAuditRow {
  id: string;
  assetId: string;
  kind: TMediaJob['kind'];
  jobIds: Record<string, string> | null;
  triggeredByProfileId: string | null;
  createdAt: string;
  errorCode: string | null;
  completedStepKeys: string[];
  newerRunId: string | null;
}

/**
 * `failed` / `failed` media_job rows of one organization created in
 * [`createdFromIso`, `createdBeforeIso`), with the step keys their `job_step`
 * ledger recorded as completed and the id of any later run for the same asset
 * and kind that is queued, running or completed.
 */
export async function listFailedMediaJobsForAudit(
  input: { organizationId: string; createdFromIso: string; createdBeforeIso: string },
  dbClient: DbOrTxClient = db
): Promise<FailedMediaJobAuditRow[]> {
  try {
    const rows = await dbClient
      .select({
        id: schema.mediaJob.id,
        assetId: schema.mediaJob.assetId,
        kind: schema.mediaJob.kind,
        jobIds: schema.mediaJob.jobIds,
        triggeredByProfileId: schema.mediaJob.triggeredByProfileId,
        createdAt: schema.mediaJob.createdAt,
        errorCode: sql<string | null>`${schema.mediaJob.error} ->> 'code'`,
        completedStepKeys: sql<string[]>`coalesce((
          select array_agg(js.step_key order by js.step_key)
          from job_step js
          where js.domain = 'media' and js.run_id = media_job.id and js.status = 'completed'
        ), '{}')`,
        newerRunId: sql<string | null>`(
          select newer.id from media_job newer
          where newer.asset_id = media_job.asset_id
            and newer.kind = media_job.kind
            and newer.created_at > media_job.created_at
            and newer.status in ('queued', 'running', 'completed')
          order by newer.created_at desc
          limit 1
        )`
      })
      .from(schema.mediaJob)
      .where(
        and(
          eq(schema.mediaJob.organizationId, input.organizationId),
          eq(schema.mediaJob.status, 'failed'),
          eq(schema.mediaJob.stage, 'failed'),
          gte(schema.mediaJob.createdAt, input.createdFromIso),
          lt(schema.mediaJob.createdAt, input.createdBeforeIso)
        )
      )
      .orderBy(schema.mediaJob.createdAt);

    return rows;
  } catch (error) {
    console.error('listFailedMediaJobsForAudit error:', error);
    throw new Error('Failed to list failed media jobs for audit');
  }
}

/**
 * Flip rows the reaper wrongly marked `failed` to `completed` with `stage`.
 * Only rows still carrying the reaper's error are changed; returns their ids.
 */
export async function markReapedMediaJobsCompleted(
  jobIds: string[],
  stage: string,
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  if (jobIds.length === 0) return [];

  try {
    const updated = await dbClient
      .update(schema.mediaJob)
      .set({
        status: 'completed',
        stage,
        progressPercent: 100,
        error: null,
        updatedAt: new Date().toISOString()
      })
      .where(
        and(
          inArray(schema.mediaJob.id, jobIds),
          eq(schema.mediaJob.status, 'failed'),
          sql`${schema.mediaJob.error} ->> 'code' = ${STUCK_AFTER_RESTART_CODE}`
        )
      )
      .returning({ id: schema.mediaJob.id });

    return updated.map((row) => row.id);
  } catch (error) {
    console.error('markReapedMediaJobsCompleted error:', error);
    throw new Error('Failed to mark reaped media jobs completed');
  }
}

export async function requestMediaJobCancel(
  jobId: string,
  orgId: string,
  dbClient: DbOrTxClient = db
): Promise<TMediaJob | null> {
  try {
    const [updated] = await dbClient
      .update(schema.mediaJob)
      .set({
        cancelRequestedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      })
      .where(
        and(
          eq(schema.mediaJob.id, jobId),
          eq(schema.mediaJob.organizationId, orgId),
          // Don't reset cancellation if the worker already finished.
          sql`${schema.mediaJob.status} not in ('completed', 'failed', 'canceled')`
        )
      )
      .returning();

    return updated ?? null;
  } catch (error) {
    console.error('requestMediaJobCancel error:', error);
    throw new Error('Failed to request media job cancel');
  }
}

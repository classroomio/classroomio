import * as schema from '@db/schema';

import { and, asc, count, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';
import type { CourseBuildTokenTotals } from '@db/schema';
import type { TCourseBuildJob, TNewCourseBuildJob } from '@db/types';

type CourseBuildJobPatch = Partial<Omit<TNewCourseBuildJob, 'id' | 'organizationId' | 'profileId' | 'createdAt'>>;

const ACTIVE_STATUSES = ['PENDING', 'RUNNING'] as const;
const UNFINISHED_SOURCE_STATUSES = ['PENDING', 'READING'] as const;
const UNFINISHED_COURSE_STATUSES = ['PLANNED', 'WRITING', 'CHECKING', 'EXPORTING'] as const;

/**
 * Runs `work` in a transaction holding the organisation's build-start advisory lock, so two starts for one organisation
 * never interleave. Returns what `work` returns; a throw rolls the transaction back.
 */
export async function withCourseBuildStartLock<Result>(
  organizationId: string,
  work: (tx: DbOrTxClient) => Promise<Result>
): Promise<Result> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`course_build_start:${organizationId}`}))`);

    return work(tx);
  });
}

/**
 * Runs `work` in a transaction that holds the job's row lock, only while the job is RUNNING, so a cancel or a reap
 * waits for the write to commit and a stage that finishes after either writes nothing. Returns null when the job was
 * not running; `work` must not resolve to null.
 */
export async function withRunningCourseBuildJob<Result>(
  jobId: string,
  work: (tx: DbOrTxClient, job: TCourseBuildJob) => Promise<Result>
): Promise<Result | null> {
  try {
    return await db.transaction(async (tx) => {
      const [job] = await tx
        .select()
        .from(schema.courseBuildJob)
        .where(and(eq(schema.courseBuildJob.id, jobId), eq(schema.courseBuildJob.status, 'RUNNING')))
        .for('update');
      if (!job) return null;

      return work(tx, job);
    });
  } catch (error) {
    console.error('withRunningCourseBuildJob error:', error);
    throw error;
  }
}

export async function hasActiveCourseBuildJob(organizationId: string, dbClient: DbOrTxClient = db): Promise<boolean> {
  try {
    const [row] = await dbClient
      .select({ id: schema.courseBuildJob.id })
      .from(schema.courseBuildJob)
      .where(
        and(
          eq(schema.courseBuildJob.organizationId, organizationId),
          inArray(schema.courseBuildJob.status, [...ACTIVE_STATUSES])
        )
      )
      .limit(1);

    return Boolean(row);
  } catch (error) {
    console.error('hasActiveCourseBuildJob error:', error);
    throw new Error('Failed to check for a running course build');
  }
}

export async function countCourseBuildJobsSince(
  organizationId: string,
  sinceIso: string,
  dbClient: DbOrTxClient = db
): Promise<number> {
  try {
    const [row] = await dbClient
      .select({ total: count() })
      .from(schema.courseBuildJob)
      .where(
        and(eq(schema.courseBuildJob.organizationId, organizationId), gte(schema.courseBuildJob.createdAt, sinceIso))
      );

    return row?.total ?? 0;
  } catch (error) {
    console.error('countCourseBuildJobsSince error:', error);
    throw new Error('Failed to count course builds');
  }
}

export async function createCourseBuildJob(
  values: TNewCourseBuildJob,
  dbClient: DbOrTxClient = db
): Promise<TCourseBuildJob> {
  try {
    const [created] = await dbClient.insert(schema.courseBuildJob).values(values).returning();
    if (!created) throw new Error('No row returned');

    return created;
  } catch (error) {
    console.error('createCourseBuildJob error:', error);
    throw new Error('Failed to create course build job');
  }
}

export async function getCourseBuildJobById(
  jobId: string,
  dbClient: DbOrTxClient = db
): Promise<TCourseBuildJob | null> {
  try {
    const [job] = await dbClient
      .select()
      .from(schema.courseBuildJob)
      .where(eq(schema.courseBuildJob.id, jobId))
      .limit(1);

    return job ?? null;
  } catch (error) {
    console.error('getCourseBuildJobById error:', error);
    throw new Error('Failed to fetch course build job');
  }
}

export async function getLatestCourseBuildJob(
  organizationId: string,
  dbClient: DbOrTxClient = db
): Promise<TCourseBuildJob | null> {
  try {
    const [job] = await dbClient
      .select()
      .from(schema.courseBuildJob)
      .where(eq(schema.courseBuildJob.organizationId, organizationId))
      .orderBy(desc(schema.courseBuildJob.createdAt))
      .limit(1);

    return job ?? null;
  } catch (error) {
    console.error('getLatestCourseBuildJob error:', error);
    throw new Error('Failed to fetch course build job');
  }
}

export async function updateCourseBuildJob(
  jobId: string,
  patch: CourseBuildJobPatch,
  dbClient: DbOrTxClient = db
): Promise<TCourseBuildJob | null> {
  try {
    const [job] = await dbClient
      .update(schema.courseBuildJob)
      .set({ ...patch, updatedAt: new Date().toISOString() })
      .where(eq(schema.courseBuildJob.id, jobId))
      .returning();

    return job ?? null;
  } catch (error) {
    console.error('updateCourseBuildJob error:', error);
    throw new Error('Failed to update course build job');
  }
}

/** Moves a PENDING job to RUNNING. Returns null when it was not pending, so a duplicate delivery does nothing. */
export async function claimCourseBuildJob(jobId: string, dbClient: DbOrTxClient = db): Promise<TCourseBuildJob | null> {
  try {
    const now = new Date().toISOString();
    const [job] = await dbClient
      .update(schema.courseBuildJob)
      .set({ status: 'RUNNING', stage: 'discover', startedAt: now, updatedAt: now })
      .where(and(eq(schema.courseBuildJob.id, jobId), eq(schema.courseBuildJob.status, 'PENDING')))
      .returning();

    return job ?? null;
  } catch (error) {
    console.error('claimCourseBuildJob error:', error);
    throw new Error('Failed to claim course build job');
  }
}

/**
 * Applies a patch only while the job is RUNNING, so a build canceled or failed in the meantime keeps its status.
 * Returns null when it was no longer running.
 */
export async function updateRunningCourseBuildJob(
  jobId: string,
  patch: CourseBuildJobPatch,
  dbClient: DbOrTxClient = db
): Promise<TCourseBuildJob | null> {
  try {
    const [job] = await dbClient
      .update(schema.courseBuildJob)
      .set({ ...patch, updatedAt: new Date().toISOString() })
      .where(and(eq(schema.courseBuildJob.id, jobId), eq(schema.courseBuildJob.status, 'RUNNING')))
      .returning();

    return job ?? null;
  } catch (error) {
    console.error('updateRunningCourseBuildJob error:', error);
    throw new Error('Failed to update course build job');
  }
}

/**
 * Adds one stage run's spend to the job: the total, each role's cost and tokens under `<stage>:<role>`, and the
 * stage's seconds. Read and written under a row lock, so stages finishing at once (one per course) never lose each
 * other's spend.
 */
export async function addCourseBuildJobCost(
  jobId: string,
  stage: string,
  spend: {
    costUsd: number;
    byRole: Record<string, number>;
    seconds: number;
    usageByRole?: Record<string, CourseBuildTokenTotals>;
  }
): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      const [job] = await tx
        .select({
          costUsd: schema.courseBuildJob.costUsd,
          costByRole: schema.courseBuildJob.costByRole,
          secondsByStage: schema.courseBuildJob.secondsByStage,
          usageByRole: schema.courseBuildJob.usageByRole
        })
        .from(schema.courseBuildJob)
        .where(eq(schema.courseBuildJob.id, jobId))
        .for('update');
      if (!job) return;

      const costByRole = { ...job.costByRole };
      for (const [role, cost] of Object.entries(spend.byRole)) {
        const key = `${stage}:${role}`;
        costByRole[key] = (costByRole[key] ?? 0) + cost;
      }
      const usageByRole = addUsage(job.usageByRole, stage, spend.usageByRole ?? {});
      const secondsByStage = { ...job.secondsByStage, [stage]: (job.secondsByStage[stage] ?? 0) + spend.seconds };
      const costUsd = job.costUsd + spend.costUsd;

      await tx
        .update(schema.courseBuildJob)
        .set({ costUsd, costByRole, secondsByStage, usageByRole, updatedAt: new Date().toISOString() })
        .where(eq(schema.courseBuildJob.id, jobId));
    });
  } catch (error) {
    console.error('addCourseBuildJobCost error:', error);
    throw new Error('Failed to record course build cost');
  }
}

function addUsage(
  stored: Record<string, CourseBuildTokenTotals>,
  stage: string,
  byRole: Record<string, CourseBuildTokenTotals>
): Record<string, CourseBuildTokenTotals> {
  const usageByRole = { ...stored };
  for (const [role, row] of Object.entries(byRole)) {
    const key = `${stage}:${role}`;
    const known = usageByRole[key];
    usageByRole[key] = known
      ? {
          requests: known.requests + row.requests,
          inputTokens: known.inputTokens + row.inputTokens,
          cacheReadTokens: known.cacheReadTokens + row.cacheReadTokens,
          cacheWriteTokens: known.cacheWriteTokens + row.cacheWriteTokens,
          outputTokens: known.outputTokens + row.outputTokens
        }
      : row;
  }

  return usageByRole;
}

/**
 * Cancels a build that is pending or running, and fails its unfinished sources and courses with a CANCELED error, in
 * one transaction; its next stage then does nothing. Returns null when it had ended.
 */
export async function cancelCourseBuildJob(
  jobId: string,
  dbClient: DbOrTxClient = db
): Promise<TCourseBuildJob | null> {
  try {
    const cancel = async (client: DbOrTxClient) => {
      const now = new Date().toISOString();
      const [job] = await client
        .update(schema.courseBuildJob)
        .set({ status: 'CANCELED', stage: 'done', finishedAt: now, updatedAt: now })
        .where(and(eq(schema.courseBuildJob.id, jobId), inArray(schema.courseBuildJob.status, [...ACTIVE_STATUSES])))
        .returning();
      if (!job) return null;

      const error = { code: 'CANCELED', message: 'The build was canceled' };
      await failUnfinishedRows(client, [jobId], error, now);

      return job;
    };

    return dbClient === db ? await db.transaction(cancel) : await cancel(dbClient);
  } catch (error) {
    console.error('cancelCourseBuildJob error:', error);
    throw new Error('Failed to cancel course build job');
  }
}

async function failUnfinishedRows(
  client: DbOrTxClient,
  jobIds: string[],
  error: { code: string; message: string },
  now: string
): Promise<void> {
  await client
    .update(schema.courseBuildSource)
    .set({ status: 'FAILED', error, updatedAt: now })
    .where(
      and(
        inArray(schema.courseBuildSource.jobId, jobIds),
        inArray(schema.courseBuildSource.status, [...UNFINISHED_SOURCE_STATUSES])
      )
    );
  await client
    .update(schema.courseBuildCourse)
    .set({ status: 'FAILED', error, updatedAt: now })
    .where(
      and(
        inArray(schema.courseBuildCourse.jobId, jobIds),
        inArray(schema.courseBuildCourse.status, [...UNFINISHED_COURSE_STATUSES])
      )
    );
}

/**
 * Fails builds that stopped making progress: a queue job that was lost leaves the row PENDING, and a worker that died
 * or a stage whose promise hung leaves it RUNNING, so the preparing screen would wait on it forever. A build counts as
 * moving while its job row, one of its sources or one of its courses was written since `staleBeforeIso`. The rest are
 * failed in one transaction, with their unfinished sources and courses, and returned so the caller can log or notify.
 */
export async function reapStalledCourseBuildJobs(
  staleBeforeIso: string,
  dbClient: DbOrTxClient = db
): Promise<Pick<TCourseBuildJob, 'id' | 'organizationId' | 'profileId' | 'stage'>[]> {
  const isStale = and(
    inArray(schema.courseBuildJob.status, [...ACTIVE_STATUSES]),
    lt(schema.courseBuildJob.updatedAt, staleBeforeIso)
  );

  const reap = async (client: DbOrTxClient) => {
    const candidates = await client
      .select({
        id: schema.courseBuildJob.id,
        organizationId: schema.courseBuildJob.organizationId,
        profileId: schema.courseBuildJob.profileId,
        stage: schema.courseBuildJob.stage
      })
      .from(schema.courseBuildJob)
      .where(isStale)
      .orderBy(asc(schema.courseBuildJob.id))
      .for('update');
    if (!candidates.length) return [];

    const stalled: typeof candidates = [];
    for (const job of candidates) {
      const [movedSource] = await client
        .select({ id: schema.courseBuildSource.id })
        .from(schema.courseBuildSource)
        .where(and(eq(schema.courseBuildSource.jobId, job.id), gte(schema.courseBuildSource.updatedAt, staleBeforeIso)))
        .limit(1);
      const [movedCourse] = await client
        .select({ id: schema.courseBuildCourse.id })
        .from(schema.courseBuildCourse)
        .where(and(eq(schema.courseBuildCourse.jobId, job.id), gte(schema.courseBuildCourse.updatedAt, staleBeforeIso)))
        .limit(1);

      if (!movedSource && !movedCourse) stalled.push(job);
    }
    if (!stalled.length) return [];

    const now = new Date().toISOString();
    const error = { code: 'STALLED', message: 'The build stopped moving and was closed' };
    const reaped = await client
      .update(schema.courseBuildJob)
      .set({ status: 'FAILED', stage: 'done', finishedAt: now, updatedAt: now, error })
      .where(
        and(
          inArray(
            schema.courseBuildJob.id,
            stalled.map((job) => job.id)
          ),
          isStale
        )
      )
      .returning({ id: schema.courseBuildJob.id });
    const reapedIds = reaped.map((row) => row.id);
    if (!reapedIds.length) return [];

    await failUnfinishedRows(client, reapedIds, error, now);

    return stalled
      .filter((job) => reapedIds.includes(job.id))
      .map(({ id, organizationId, profileId, stage }) => ({ id, organizationId, profileId, stage }));
  };

  try {
    return dbClient === db ? await db.transaction(reap) : await reap(dbClient);
  } catch (error) {
    console.error('reapStalledCourseBuildJobs error:', error);
    throw new Error('Failed to reap stalled course builds');
  }
}

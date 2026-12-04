import * as schema from '@db/schema';

import { and, asc, count, desc, eq, gte, inArray, isNotNull, lt, ne, notInArray, or, sql } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';
import type { CourseBuildTokenTotals, TCourseBuildStoredPageTheme } from '@db/types';
import type { TCourseBuildJob, TNewCourseBuildJob } from '@db/types';

type CourseBuildJobPatch = Partial<Omit<TNewCourseBuildJob, 'id' | 'organizationId' | 'profileId' | 'createdAt'>>;

const ACTIVE_STATUSES = ['PENDING', 'RUNNING'] as const;
const UNFINISHED_SOURCE_STATUSES = ['PENDING', 'READING'] as const;
const UNFINISHED_COURSE_STATUSES = ['PLANNED', 'WRITING', 'CHECKING', 'EXPORTING'] as const;
/** An ended build holds no budget: whatever its crashed requests left reserved is dropped with it. */
const NO_RESERVATIONS = { reservedUsd: 0, reservedUsdByHolder: {} };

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

/** What `holder` reserves of the build's budget, from `reserved_usd_by_holder`. */
function heldBy(holder: string) {
  return sql`coalesce((${schema.courseBuildJob.reservedUsdByHolder} ->> ${holder}::text)::numeric, 0)`;
}

/**
 * Reserves `amountUsd` of a build's budget for `holder` in one statement, so requests in flight at once, in any
 * process, can never all pass a check that each passes alone. It succeeds while the spend so far plus every
 * reservation and this one fits `limitUsd`, or while nothing is reserved and anything is left, so a build overshoots
 * by one request at most. Returns `wait` while other reservations hold the rest, and `spent` once the budget is spent
 * or the build is no longer RUNNING. Settling stays open after the build ends, so a request admitted before still
 * records its cost.
 */
export async function reserveCourseBuildBudget(
  jobId: string,
  holder: string,
  amountUsd: number,
  limitUsd: number
): Promise<'reserved' | 'wait' | 'spent'> {
  try {
    const amount = sql`${amountUsd}::numeric`;
    const { costUsd, reservedUsd, reservedUsdByHolder } = schema.courseBuildJob;
    const [reserved] = await db
      .update(schema.courseBuildJob)
      .set({
        reservedUsd: sql`${reservedUsd} + ${amount}`,
        reservedUsdByHolder: sql`jsonb_set(${reservedUsdByHolder}, array[${holder}::text], to_jsonb(${heldBy(holder)} + ${amount}))`
      })
      .where(
        and(
          eq(schema.courseBuildJob.id, jobId),
          eq(schema.courseBuildJob.status, 'RUNNING'),
          lt(costUsd, limitUsd),
          or(eq(reservedUsd, 0), sql`${costUsd} + ${reservedUsd} + ${amount} <= ${limitUsd}::double precision`)
        )
      )
      .returning({ id: schema.courseBuildJob.id });
    if (reserved) return 'reserved';

    const [job] = await db
      .select({ costUsd, status: schema.courseBuildJob.status })
      .from(schema.courseBuildJob)
      .where(eq(schema.courseBuildJob.id, jobId));
    const isOpen = job?.status === 'RUNNING' && job.costUsd < limitUsd;

    return isOpen ? 'wait' : 'spent';
  } catch (error) {
    console.error('reserveCourseBuildBudget error:', error);
    throw new Error('Failed to reserve course build budget');
  }
}

/**
 * Holds `amountUsd` of a running build's budget for `holder` in the job's row lock, when `fits` says what the budget has
 * left over pays for it, so the check and the hold that another stage's check then sees are one: two stages asking at
 * once never both take the same money. Returns false when the build is not running or `fits` says no. A hold is freed
 * by `releaseCourseBuildHold` once its request has settled, and by `releaseCourseBuildReservations` when its stage's
 * worker died holding it.
 */
export async function holdCourseBuildBudget(
  jobId: string,
  holder: string,
  amountUsd: number,
  fits: (job: TCourseBuildJob, tx: DbOrTxClient) => Promise<boolean>
): Promise<boolean> {
  try {
    const amount = sql`${amountUsd}::numeric`;
    const { reservedUsd, reservedUsdByHolder } = schema.courseBuildJob;
    const held = await withRunningCourseBuildJob(jobId, async (tx, job) => {
      if (!(await fits(job, tx))) return false;
      await tx
        .update(schema.courseBuildJob)
        .set({
          reservedUsd: sql`${reservedUsd} + ${amount}`,
          reservedUsdByHolder: sql`jsonb_set(${reservedUsdByHolder}, array[${holder}::text], to_jsonb(${heldBy(holder)} + ${amount}))`
        })
        .where(eq(schema.courseBuildJob.id, jobId));

      return true;
    });

    return held === true;
  } catch (error) {
    console.error('holdCourseBuildBudget error:', error);
    throw new Error('Failed to hold the course build budget');
  }
}

/** Frees `amountUsd` of what `holder` reserves and records no spend: the hold of one request that settled on its own. */
export async function releaseCourseBuildHold(jobId: string, holder: string, amountUsd: number): Promise<void> {
  await settleCourseBuildBudget(jobId, holder, amountUsd, 0);
}

/**
 * Frees one reservation of `holder` and adds what its request cost to the build's spend, in one statement. It never
 * frees more than the holder still reserves, so a request that settles after its build ended, or after its holder was
 * cleared, only adds its cost.
 */
export async function settleCourseBuildBudget(
  jobId: string,
  holder: string,
  reservedUsd: number,
  costUsd: number
): Promise<void> {
  try {
    const amount = sql`${reservedUsd}::numeric`;
    const column = schema.courseBuildJob;
    await db
      .update(column)
      .set({
        costUsd: sql`${column.costUsd} + ${costUsd}::double precision`,
        reservedUsd: sql`${column.reservedUsd} - least(${amount}, ${heldBy(holder)})`,
        reservedUsdByHolder: sql`case when ${heldBy(holder)} > ${amount}
          then jsonb_set(${column.reservedUsdByHolder}, array[${holder}::text], to_jsonb(${heldBy(holder)} - ${amount}))
          else ${column.reservedUsdByHolder} - ${holder}::text end`,
        updatedAt: new Date().toISOString()
      })
      .where(eq(column.id, jobId));
  } catch (error) {
    console.error('settleCourseBuildBudget error:', error);
    throw new Error('Failed to settle course build budget');
  }
}

/** Frees everything `holder` still reserves: what an attempt of its stage left behind when its worker died. Refreshes
 * the row, so a build picked up after a long queue wait is not reaped before its first heartbeat. */
export async function releaseCourseBuildReservations(jobId: string, holder: string): Promise<void> {
  try {
    const column = schema.courseBuildJob;
    await db
      .update(column)
      .set({
        reservedUsd: sql`${column.reservedUsd} - ${heldBy(holder)}`,
        reservedUsdByHolder: sql`${column.reservedUsdByHolder} - ${holder}::text`,
        updatedAt: new Date().toISOString()
      })
      .where(eq(column.id, jobId));
  } catch (error) {
    console.error('releaseCourseBuildReservations error:', error);
    throw new Error('Failed to release course build reservations');
  }
}

/** Marks an active build as alive without changing it, so the reaper knows a stage is still working on it. */
export async function touchCourseBuildJob(jobId: string): Promise<void> {
  try {
    await db
      .update(schema.courseBuildJob)
      .set({ updatedAt: new Date().toISOString() })
      .where(and(eq(schema.courseBuildJob.id, jobId), inArray(schema.courseBuildJob.status, [...ACTIVE_STATUSES])));
  } catch (error) {
    console.error('touchCourseBuildJob error:', error);
    throw new Error('Failed to refresh course build job');
  }
}

/**
 * Claims the design of the build's page theme for one export while the build runs: when no export has claimed it, or
 * the claim was made before `staleBefore` by an export that died. Returns whether this export holds the claim.
 */
export async function claimCourseBuildPageTheme(jobId: string, staleBefore: string): Promise<boolean> {
  try {
    const now = new Date().toISOString();
    const claimed = await db
      .update(schema.courseBuildJob)
      .set({ pageTheme: { state: 'designing', since: now }, updatedAt: now })
      .where(
        and(
          eq(schema.courseBuildJob.id, jobId),
          eq(schema.courseBuildJob.status, 'RUNNING'),
          or(
            sql`${schema.courseBuildJob.pageTheme} is null`,
            and(
              sql`${schema.courseBuildJob.pageTheme}->>'state' = 'designing'`,
              sql`${schema.courseBuildJob.pageTheme}->>'since' < ${staleBefore}`
            )
          )
        )
      )
      .returning({ id: schema.courseBuildJob.id });

    return claimed.length > 0;
  } catch (error) {
    console.error('claimCourseBuildPageTheme error:', error);
    throw new Error('Failed to claim the course build page theme');
  }
}

/** Stores the build's page theme, or why it uses the default theme. */
export async function setCourseBuildPageTheme(jobId: string, pageTheme: TCourseBuildStoredPageTheme): Promise<void> {
  try {
    await db.update(schema.courseBuildJob).set({ pageTheme }).where(eq(schema.courseBuildJob.id, jobId));
  } catch (error) {
    console.error('setCourseBuildPageTheme error:', error);
    throw new Error('Failed to store the course build page theme');
  }
}

/**
 * Stores the build's page theme while none is stored, and returns the theme the job ends with: the one it wrote, or the
 * one another export had already stored, which it never overwrites. Null when the job is gone.
 */
export async function setCourseBuildPageThemeIfUnset(
  jobId: string,
  pageTheme: TCourseBuildStoredPageTheme
): Promise<TCourseBuildJob['pageTheme'] | null> {
  try {
    const column = schema.courseBuildJob;
    const [stored] = await db
      .update(column)
      .set({ pageTheme, updatedAt: new Date().toISOString() })
      .where(and(eq(column.id, jobId), sql`${column.pageTheme} is null`))
      .returning({ pageTheme: column.pageTheme });
    if (stored) return stored.pageTheme;

    const [job] = await db.select({ pageTheme: column.pageTheme }).from(column).where(eq(column.id, jobId));

    return job?.pageTheme ?? null;
  } catch (error) {
    console.error('setCourseBuildPageThemeIfUnset error:', error);
    throw new Error('Failed to store the course build page theme');
  }
}

/**
 * The newest page theme an earlier build of the organisation designed for the same page contract and brand tokens, so
 * a later build reuses it instead of designing another; null when there is none.
 */
export async function findOrganizationPageTheme(
  organizationId: string,
  contractVersion: number,
  tokensHash: string
): Promise<{ jobId: string; pageTheme: TCourseBuildStoredPageTheme } | null> {
  try {
    const [row] = await db
      .select({ jobId: schema.courseBuildJob.id, pageTheme: schema.courseBuildJob.pageTheme })
      .from(schema.courseBuildJob)
      .where(
        and(
          eq(schema.courseBuildJob.organizationId, organizationId),
          sql`${schema.courseBuildJob.pageTheme}->>'state' = 'ready'`,
          sql`${schema.courseBuildJob.pageTheme}->'theme'->>'tokensHash' = ${tokensHash}`,
          sql`(${schema.courseBuildJob.pageTheme}->'theme'->>'contractVersion')::int = ${contractVersion}`
        )
      )
      .orderBy(desc(schema.courseBuildJob.createdAt))
      .limit(1);

    return row?.pageTheme ? { jobId: row.jobId, pageTheme: row.pageTheme } : null;
  } catch (error) {
    console.error('findOrganizationPageTheme error:', error);
    throw new Error('Failed to find an organisation page theme');
  }
}

/**
 * Adds one stage run's spend to the job: each role's cost and tokens under `<stage>:<role>`, and the stage's seconds.
 * The total is added request by request, as each settles its reservation (`settleCourseBuildBudget`). Read and written
 * under a row lock, so stages finishing at once (one per course) never lose each other's spend.
 */
export async function addCourseBuildJobCost(
  jobId: string,
  stage: string,
  spend: {
    byRole: Record<string, number>;
    seconds: number;
    usageByRole?: Record<string, CourseBuildTokenTotals>;
  }
): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      const [job] = await tx
        .select({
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

      await tx
        .update(schema.courseBuildJob)
        .set({ costByRole, secondsByStage, usageByRole, updatedAt: new Date().toISOString() })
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
          outputTokens: known.outputTokens + row.outputTokens,
          ...((known.fallbackRequests || row.fallbackRequests) && {
            fallbackRequests: (known.fallbackRequests ?? 0) + (row.fallbackRequests ?? 0)
          })
        }
      : row;
  }

  return usageByRole;
}

export type TCancelCourseBuildOutcome =
  | { status: 'canceled'; job: TCourseBuildJob & { endedStage: TCourseBuildJob['stage'] } }
  | { status: 'ended' }
  | { status: 'courses-created' };

/**
 * Cancels a build under its row lock, and fails its unfinished sources and courses with a CANCELED error. With
 * `unlessCourses`, the course check sits under the same lock, so a course a worker just wrote READY refuses the cancel
 * instead of landing in an organisation whose build was canceled beside it.
 */
async function cancelCourseBuildUnderLock(
  client: DbOrTxClient,
  jobId: string,
  unlessCourses: boolean
): Promise<TCancelCourseBuildOutcome> {
  const now = new Date().toISOString();
  const [current] = await client
    .select({ stage: schema.courseBuildJob.stage })
    .from(schema.courseBuildJob)
    .where(and(eq(schema.courseBuildJob.id, jobId), inArray(schema.courseBuildJob.status, [...ACTIVE_STATUSES])))
    .for('update');
  if (!current) return { status: 'ended' };

  if (unlessCourses) {
    const [built] = await client
      .select({ id: schema.courseBuildCourse.id })
      .from(schema.courseBuildCourse)
      .where(
        and(
          eq(schema.courseBuildCourse.jobId, jobId),
          eq(schema.courseBuildCourse.status, 'READY'),
          isNotNull(schema.courseBuildCourse.courseId)
        )
      )
      .limit(1);
    if (built) return { status: 'courses-created' };
  }

  const [job] = await client
    .update(schema.courseBuildJob)
    .set({ status: 'CANCELED', stage: 'done', finishedAt: now, updatedAt: now, ...NO_RESERVATIONS })
    .where(and(eq(schema.courseBuildJob.id, jobId), inArray(schema.courseBuildJob.status, [...ACTIVE_STATUSES])))
    .returning();
  if (!job) return { status: 'ended' };

  const error = { code: 'CANCELED', message: 'The build was canceled' };
  await failUnfinishedRows(client, [jobId], error, now);

  return { status: 'canceled', job: { ...job, endedStage: current.stage } };
}

/**
 * Cancels a build that is pending or running, and fails its unfinished sources and courses with a CANCELED error, in
 * one transaction; its next stage then does nothing. Returns null when it had ended.
 */
export async function cancelCourseBuildJob(
  jobId: string,
  dbClient: DbOrTxClient = db
): Promise<(TCourseBuildJob & { endedStage: TCourseBuildJob['stage'] }) | null> {
  try {
    const cancel = async (client: DbOrTxClient) => {
      const outcome = await cancelCourseBuildUnderLock(client, jobId, false);

      return outcome.status === 'canceled' ? outcome.job : null;
    };

    return dbClient === db ? await db.transaction(cancel) : await cancel(dbClient);
  } catch (error) {
    console.error('cancelCourseBuildJob error:', error);
    throw new Error('Failed to cancel course build job');
  }
}

/**
 * Cancels a build only while it created no course in the organisation: the check and the cancel share the build's row
 * lock, so a course that becomes ready meanwhile cannot land beside the cancel. Returns `courses-created` for such a
 * build and `ended` for one that had already ended, leaving both unchanged.
 */
export async function cancelCourseBuildJobBeforeCourses(
  jobId: string,
  dbClient: DbOrTxClient = db
): Promise<TCancelCourseBuildOutcome> {
  try {
    return dbClient === db
      ? await db.transaction((client) => cancelCourseBuildUnderLock(client, jobId, true))
      : await cancelCourseBuildUnderLock(dbClient, jobId, true);
  } catch (error) {
    console.error('cancelCourseBuildJobBeforeCourses error:', error);
    throw new Error('Failed to cancel course build job');
  }
}

/**
 * Fails a build that never started: only while it is still PENDING, so a cancel or a worker claim in the meantime
 * keeps its outcome. Returns null when it was no longer pending.
 */
export async function failPendingCourseBuildJob(
  jobId: string,
  error: { code: string; message: string },
  dbClient: DbOrTxClient = db
): Promise<TCourseBuildJob | null> {
  try {
    const now = new Date().toISOString();
    const [job] = await dbClient
      .update(schema.courseBuildJob)
      .set({ status: 'FAILED', stage: 'done', finishedAt: now, updatedAt: now, error, ...NO_RESERVATIONS })
      .where(and(eq(schema.courseBuildJob.id, jobId), eq(schema.courseBuildJob.status, 'PENDING')))
      .returning();

    return job ?? null;
  } catch (dbError) {
    console.error('failPendingCourseBuildJob error:', dbError);
    throw new Error('Failed to fail course build job');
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
 * moving while its job row, one of its sources or one of its courses was written since `staleBeforeIso`, or while one
 * of its stages waits in a queue (`queuedJobIds`). The rest are failed in one transaction, with their unfinished
 * sources and courses, and returned so the caller can log or notify. Unfinished workspace courses are returned with
 * each build, so the caller deletes them after the transaction commits instead of inside it.
 */
export async function reapStalledCourseBuildJobs(
  staleBeforeIso: string,
  queuedJobIds: string[] = [],
  dbClient: DbOrTxClient = db
): Promise<
  Array<
    Pick<TCourseBuildJob, 'id' | 'organizationId' | 'profileId' | 'stage'> & {
      courses: Array<{ id: string; courseId: string }>;
    }
  >
> {
  const isStale = and(
    inArray(schema.courseBuildJob.status, [...ACTIVE_STATUSES]),
    lt(schema.courseBuildJob.updatedAt, staleBeforeIso),
    queuedJobIds.length ? notInArray(schema.courseBuildJob.id, queuedJobIds) : undefined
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

    const candidateIds = candidates.map((job) => job.id);
    const [movedSources, movedCourses] = await Promise.all([
      client
        .selectDistinct({ jobId: schema.courseBuildSource.jobId })
        .from(schema.courseBuildSource)
        .where(
          and(
            inArray(schema.courseBuildSource.jobId, candidateIds),
            gte(schema.courseBuildSource.updatedAt, staleBeforeIso)
          )
        ),
      client
        .selectDistinct({ jobId: schema.courseBuildCourse.jobId })
        .from(schema.courseBuildCourse)
        .where(
          and(
            inArray(schema.courseBuildCourse.jobId, candidateIds),
            gte(schema.courseBuildCourse.updatedAt, staleBeforeIso)
          )
        )
    ]);
    const movedIds = new Set([...movedSources, ...movedCourses].map((row) => row.jobId));
    const stalled = candidates.filter((job) => !movedIds.has(job.id));
    if (!stalled.length) return [];

    const now = new Date().toISOString();
    const error = { code: 'STALLED', message: 'The build stopped moving and was closed' };
    const reaped = await client
      .update(schema.courseBuildJob)
      .set({ status: 'FAILED', stage: 'done', finishedAt: now, updatedAt: now, error, ...NO_RESERVATIONS })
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

    const orphaned = await client
      .select({
        id: schema.courseBuildCourse.id,
        jobId: schema.courseBuildCourse.jobId,
        courseId: schema.courseBuildCourse.courseId
      })
      .from(schema.courseBuildCourse)
      .where(
        and(
          inArray(schema.courseBuildCourse.jobId, reapedIds),
          ne(schema.courseBuildCourse.status, 'READY'),
          isNotNull(schema.courseBuildCourse.courseId)
        )
      );
    const orphanedByJob = new Map<string, Array<{ id: string; courseId: string }>>();
    for (const row of orphaned) {
      if (!row.courseId) continue;
      orphanedByJob.set(row.jobId, [...(orphanedByJob.get(row.jobId) ?? []), { id: row.id, courseId: row.courseId }]);
    }

    return stalled
      .filter((job) => reapedIds.includes(job.id))
      .map(({ id, organizationId, profileId, stage }) => ({
        id,
        organizationId,
        profileId,
        stage,
        courses: orphanedByJob.get(id) ?? []
      }));
  };

  try {
    return dbClient === db ? await db.transaction(reap) : await reap(dbClient);
  } catch (error) {
    console.error('reapStalledCourseBuildJobs error:', error);
    throw new Error('Failed to reap stalled course builds');
  }
}

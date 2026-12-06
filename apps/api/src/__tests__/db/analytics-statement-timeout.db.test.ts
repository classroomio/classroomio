import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import { runAnalyticsQuery } from '@cio/db/queries/analytics';
import { ZAnalyticsQuerySpec } from '@cio/utils/validation/analytics';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const scope = { orgId: randomUUID(), type: 'cohort' as const, id: randomUUID() };
const input = { scope, orderedItems: [] };
const spec = ZAnalyticsQuerySpec.parse({
  source: 'student',
  measures: [{ metric: 'rows', agg: 'count' }],
  limit: 10,
  page: 1
});

const STATEMENT_CANCELED = '57014';

/** Postgres error code anywhere in the error's cause chain. */
function postgresErrorCode(error: unknown): string | undefined {
  let current: unknown = error;

  while (current instanceof Error) {
    const code = (current as Error & { code?: unknown }).code;
    if (typeof code === 'string') return code;

    current = current.cause;
  }

  return undefined;
}

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }

  throw new Error('Expected the promise to reject');
}

async function firstValue(query: ReturnType<typeof sql>, executor: Pick<typeof db, 'execute'> = db) {
  const result = await executor.execute(query);
  const rows = Array.from(result) as Array<{ value: unknown }>;

  return rows[0]?.value;
}

/** Holds an exclusive lock on `organizationmember` in another transaction while `run` executes. */
async function whileTableLocked<T>(run: (lockHolderPid: number) => Promise<T>): Promise<T> {
  let releaseLock!: () => void;
  let reportPid!: (pid: number) => void;
  const lockReleased = new Promise<void>((resolve) => (releaseLock = resolve));
  const lockHeld = new Promise<number>((resolve) => (reportPid = resolve));

  const holder = db.transaction(async (tx) => {
    await tx.execute(sql`LOCK TABLE organizationmember IN ACCESS EXCLUSIVE MODE`);
    const pid = await firstValue(sql`SELECT pg_backend_pid() AS value`, tx);
    reportPid(Number(pid));
    await lockReleased;
  });

  const lockHolderPid = await lockHeld;

  try {
    return await run(lockHolderPid);
  } finally {
    releaseLock();
    await holder;
  }
}

describe.skipIf(!shouldRun)('analytics statement timeout (database)', () => {
  it('cancels a slow query and leaves no open transaction', async () => {
    await whileTableLocked(async (lockHolderPid) => {
      const startedAt = Date.now();

      const error = await rejectionOf(runAnalyticsQuery(spec, input, db, { statementTimeoutMs: 200 }));

      expect(postgresErrorCode(error)).toBe(STATEMENT_CANCELED);

      expect(Date.now() - startedAt).toBeLessThan(5_000);

      const openTransactions = await firstValue(sql`
        SELECT count(*)::int AS value
        FROM pg_stat_activity
        WHERE datname = current_database()
          AND pid <> ${lockHolderPid}
          AND state IN ('idle in transaction', 'idle in transaction (aborted)')
      `);

      expect(openTransactions).toBe(0);
    });
  });

  it('runs normally under the default timeout', async () => {
    const result = await runAnalyticsQuery(spec, input);

    expect(result.rows).toEqual([{ rows__count: 0 }]);
  });

  it("restores the caller's statement timeout when given a transaction", async () => {
    const timeoutAfterRun = await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL statement_timeout = '7s'`);
      await runAnalyticsQuery(spec, input, tx, { statementTimeoutMs: 1_000 });

      return firstValue(sql`SELECT current_setting('statement_timeout') AS value`, tx);
    });

    expect(timeoutAfterRun).toBe('7s');
  });

  it("applies the timeout inside the caller's transaction", async () => {
    await whileTableLocked(async () => {
      const outcome = db.transaction(async (tx) => {
        await runAnalyticsQuery(spec, input, tx, { statementTimeoutMs: 200 });
      });

      expect(postgresErrorCode(await rejectionOf(outcome))).toBe(STATEMENT_CANCELED);
    });
  });
});

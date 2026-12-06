import { randomUUID } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { db, type TxClient } from '@cio/db/drizzle';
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

  const holderEndedEarly = holder.then(() => {
    throw new Error('The lock holder ended before taking the lock');
  });
  const lockHolderPid = await Promise.race([lockHeld, holderEndedEarly]);

  try {
    return await run(lockHolderPid);
  } finally {
    releaseLock();
    await holder;
  }
}

/** `tx` with every savepoint's statement replaced by `replacement`; the count query is the only one in a savepoint. */
function withCountStatement(tx: TxClient, replacement: SQL): TxClient {
  const replaceStatement = (savepoint: TxClient): TxClient =>
    Object.create(savepoint, { execute: { value: () => savepoint.execute(replacement) } });

  return Object.create(tx, {
    transaction: {
      value: <T>(run: (savepoint: TxClient) => Promise<T>) =>
        tx.transaction((savepoint) => run(replaceStatement(savepoint)))
    }
  });
}

/** A database client whose transactions replace the count statement with `replacement`. */
function dbWithCountStatement(replacement: SQL) {
  return {
    transaction: <T>(run: (tx: TxClient) => Promise<T>) =>
      db.transaction((tx) => run(withCountStatement(tx, replacement)))
  };
}

const pastTheEnd = { ...spec, page: 2 };

describe.skipIf(!shouldRun)('analytics count fallback (database)', () => {
  it('returns a total of 0 when the count fails on a page past the end', async () => {
    const client = dbWithCountStatement(sql`SELECT 1 / 0`);

    const result = await runAnalyticsQuery(pastTheEnd, input, client as never);

    expect(result).toMatchObject({ rows: [], total: 0 });
  });

  it('rethrows a count that hits the statement timeout', async () => {
    const client = dbWithCountStatement(sql`SELECT pg_sleep(2)`);

    const error = await rejectionOf(runAnalyticsQuery(pastTheEnd, input, client as never, { statementTimeoutMs: 200 }));

    expect(postgresErrorCode(error)).toBe(STATEMENT_CANCELED);
  });

  it("keeps the caller's transaction usable after a failed count", async () => {
    const outcome = await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL statement_timeout = '7s'`);
      const result = await runAnalyticsQuery(pastTheEnd, input, withCountStatement(tx, sql`SELECT 1 / 0`));
      const timeout = await firstValue(sql`SELECT current_setting('statement_timeout') AS value`, tx);

      return { total: result.total, timeout };
    });

    expect(outcome).toEqual({ total: 0, timeout: '7s' });
  });

  it("restores the caller's timeout after a count timeout and keeps its transaction usable", async () => {
    const outcome = await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL statement_timeout = '7s'`);
      const slowCountTx = withCountStatement(tx, sql`SELECT pg_sleep(2)`);
      const error = await rejectionOf(runAnalyticsQuery(pastTheEnd, input, slowCountTx, { statementTimeoutMs: 200 }));
      const timeout = await firstValue(sql`SELECT current_setting('statement_timeout') AS value`, tx);

      return { code: postgresErrorCode(error), timeout };
    });

    expect(outcome).toEqual({ code: STATEMENT_CANCELED, timeout: '7s' });
  });
});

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

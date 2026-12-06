import { sql } from 'drizzle-orm';
import { PgTransaction } from 'drizzle-orm/pg-core';

import { db, type DbOrTxClient } from '@db/drizzle';
import { ANALYTICS_LIMITS } from '@cio/utils/constants/analytics';
import type { TAnalyticsQuerySpec } from '@cio/utils/validation/analytics';

import { OperationalQueryError } from '../query-errors';
import { compileAnalyticsQuery } from './compile';
import type { AnalyticsOrderedItem, AnalyticsQueryOutput, AnalyticsRow, AnalyticsScopeRef } from './types';

const TOTAL_COLUMN = '__total';
const STATEMENT_CANCELED = '57014';

type AnalyticsRunOptions = { statementTimeoutMs?: number };

function withoutTotal(row: Record<string, unknown>): AnalyticsRow {
  return Object.fromEntries(Object.entries(row).filter(([key]) => key !== TOTAL_COLUMN)) as AnalyticsRow;
}

async function setStatementTimeout(dbClient: DbOrTxClient, value: string): Promise<void> {
  await dbClient.execute(sql`SELECT set_config('statement_timeout', ${value}, true)`);
}

async function readStatementTimeout(dbClient: DbOrTxClient): Promise<string> {
  const result = await dbClient.execute(sql`SELECT current_setting('statement_timeout') AS value`);
  const rows = Array.from(result) as Array<{ value: string }>;

  return rows[0]?.value ?? '0';
}

/** A count that hit the statement timeout inside its savepoint, so the enclosing transaction is still usable. */
class RecoveredCountTimeout extends Error {
  constructor(readonly timeout: unknown) {
    super('The analytics count hit the statement timeout');
  }
}

/**
 * Runs `run` in the caller's transaction under `timeout`, then restores the caller's own timeout. It is also restored
 * after a recovered count timeout; any other failure leaves that transaction aborted.
 */
async function runInCallerTransaction<T>(
  tx: DbOrTxClient,
  timeout: string,
  run: (txClient: DbOrTxClient) => Promise<T>
): Promise<T> {
  const callerTimeout = await readStatementTimeout(tx);
  await setStatementTimeout(tx, timeout);

  try {
    const result = await run(tx);
    await setStatementTimeout(tx, callerTimeout);

    return result;
  } catch (error) {
    if (error instanceof RecoveredCountTimeout) await setStatementTimeout(tx, callerTimeout);

    throw error;
  }
}

/**
 * Runs `run` in a transaction whose statement timeout is `timeoutMs`. A caller's transaction is reused rather than
 * nested.
 */
async function withStatementTimeout<T>(
  dbClient: DbOrTxClient,
  timeoutMs: number,
  run: (txClient: DbOrTxClient) => Promise<T>
): Promise<T> {
  const timeout = `${timeoutMs}ms`;

  try {
    if (dbClient instanceof PgTransaction) return await runInCallerTransaction(dbClient, timeout, run);

    return await dbClient.transaction(async (tx) => {
      await setStatementTimeout(tx, timeout);

      return run(tx);
    });
  } catch (error) {
    throw error instanceof RecoveredCountTimeout ? error.timeout : error;
  }
}

function isStatementTimeout(error: unknown): boolean {
  let current: unknown = error;

  while (current instanceof Error) {
    const failure = current as Error & { code?: unknown; cause?: unknown };
    if (failure.code === STATEMENT_CANCELED) return true;

    current = failure.cause;
  }

  return false;
}

/**
 * Grouped-row total for a page past the first, read in a savepoint so a failed count leaves the transaction usable.
 * Zero for the first page and when the count fails; a statement timeout is rethrown.
 */
async function countAnalyticsTotal(
  spec: TAnalyticsQuerySpec,
  input: { scope: AnalyticsScopeRef; orderedItems: AnalyticsOrderedItem[] },
  txClient: DbOrTxClient
): Promise<number> {
  if (spec.page <= 1) return 0;

  try {
    const { query } = compileAnalyticsQuery({ ...spec, page: 1, limit: 1 }, input);

    return await txClient.transaction(async (savepoint) => {
      const result = await savepoint.execute(query);
      const rows = Array.from(result) as Array<Record<string, unknown>>;

      return Number(rows[0]?.[TOTAL_COLUMN] ?? 0);
    });
  } catch (error) {
    if (isStatementTimeout(error)) throw new RecoveredCountTimeout(error);

    console.error('countAnalyticsTotal error:', error);

    return 0;
  }
}

/**
 * Runs one analytics spec in one transaction, capped at `ANALYTICS_LIMITS.statementTimeoutMs` per statement unless
 * `options.statementTimeoutMs` overrides it. `total` counts the grouped rows before limit and offset, including on a
 * page past the end, where a second query fetches it.
 */
export async function runAnalyticsQuery(
  spec: TAnalyticsQuerySpec,
  input: { scope: AnalyticsScopeRef; orderedItems: AnalyticsOrderedItem[] },
  dbClient: DbOrTxClient = db,
  options: AnalyticsRunOptions = {}
): Promise<AnalyticsQueryOutput> {
  try {
    const { query, columns } = compileAnalyticsQuery(spec, input);
    const timeoutMs = options.statementTimeoutMs ?? ANALYTICS_LIMITS.statementTimeoutMs;

    return await withStatementTimeout(dbClient, timeoutMs, async (txClient) => {
      const result = await txClient.execute(query);
      const rows = Array.from(result) as Array<Record<string, unknown>>;
      const total =
        rows.length > 0 ? Number(rows[0]?.[TOTAL_COLUMN] ?? 0) : await countAnalyticsTotal(spec, input, txClient);

      return { columns, rows: rows.map(withoutTotal), total };
    });
  } catch (error) {
    if (error instanceof OperationalQueryError) throw error;

    console.error('runAnalyticsQuery error:', error);
    const message = `Failed to run analytics query: ${error instanceof Error ? error.message : 'Unknown error'}`;
    throw Object.assign(new Error(message), { cause: error });
  }
}

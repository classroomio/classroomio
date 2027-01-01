import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';

import { DATA_QUERY_LIMITS, type DataQueryErrorCode } from '@cio/utils/constants/data-query';

import { DATA_QUERY_ROLE } from './catalog';
import { getDataQueryDb, type DataQueryDb } from './client';
import { getDataQueryRoleProblems } from './role-check';

const STATEMENT_CANCELED = '57014';

/** A failure the caller may show. Every other failure is logged and surfaces as a generic error. */
export class DataQueryError extends Error {
  constructor(
    readonly code: DataQueryErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'DataQueryError';
  }
}

/**
 * `signal` cancels the running statement on the server when it aborts, for example when the client disconnects.
 * `onConnected` runs once a connection is held, before the statement starts; throwing stops the query.
 */
export type DataQueryRunOptions = {
  statementTimeoutMs?: number;
  signal?: AbortSignal;
  onConnected?: () => Promise<void>;
};

export type DataQueryResult = {
  columns: string[];
  rows: Array<Record<string, unknown>>;
};

const dialect = new PgDialect();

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
 * Runs `query` for `orgId` in a read-only transaction as `cio_query`, which can read only the `query_api` views.
 * Every setting is transaction-local, so nothing outlives the transaction on a pooled connection. Refuses to run
 * while `cio_query` is not safe (see `getDataQueryRoleProblems`).
 */
export async function runDataQuery(
  orgId: string,
  query: SQL,
  options: DataQueryRunOptions = {},
  client: DataQueryDb = getDataQueryDb()
): Promise<DataQueryResult> {
  const statementTimeoutMs = options.statementTimeoutMs ?? DATA_QUERY_LIMITS.statementTimeoutMs;

  try {
    const problems = await getDataQueryRoleProblems(client);
    if (problems.length > 0) {
      throw new DataQueryError('QUERY_UNAVAILABLE', 'Data queries are unavailable right now. Try again later.');
    }

    const compiled = dialect.sqlToQuery(query);

    return await client.$client.begin('read only', async (tx) => {
      await options.onConnected?.();

      // `set_config('role', …, true)` is `SET LOCAL ROLE`. It goes first, so the rest runs as `cio_query`.
      // JIT is off: the anchor joins inflate row estimates, and compiling then costs seconds on a query of milliseconds.
      await tx`
        SELECT
          set_config('role', ${DATA_QUERY_ROLE}, true),
          set_config('cio.org_id', ${orgId}, true),
          set_config('statement_timeout', ${`${statementTimeoutMs}ms`}, true),
          set_config('idle_in_transaction_session_timeout', ${`${DATA_QUERY_LIMITS.idleInTransactionTimeoutMs}ms`}, true),
          set_config('work_mem', ${DATA_QUERY_LIMITS.workMem}, true),
          set_config('jit', 'off', true)
      `;

      options.signal?.throwIfAborted();
      const pending = tx.unsafe(compiled.sql, compiled.params as never[]);
      const cancel = () => void pending.cancel();
      options.signal?.addEventListener('abort', cancel, { once: true });

      try {
        const result = await pending;

        return {
          columns: result.columns?.map((column) => column.name) ?? [],
          rows: Array.from(result) as Array<Record<string, unknown>>
        };
      } finally {
        options.signal?.removeEventListener('abort', cancel);
      }
    });
  } catch (error) {
    if (error instanceof DataQueryError) throw error;

    if (isStatementTimeout(error)) {
      throw new DataQueryError(
        'QUERY_TIMEOUT',
        'The query took too long. Add a date filter or aggregate, then try again.'
      );
    }
    if (options.signal?.aborted) throw error;

    console.error('runDataQuery error:', error);
    throw Object.assign(new Error('Data query failed'), { cause: error });
  }
}

import { createHash } from 'node:crypto';

import { compileDataQuery, DATA_QUERY_CATALOG, runDataQuery, type CompiledDataQuery } from '@cio/db/queries/data-query';
import {
  DATA_QUERY_CATALOG_VERSION,
  DATA_QUERY_LIMITS,
  type DataQueryValueType
} from '@cio/utils/constants/data-query';
import { neutralizeFormula } from '@cio/utils/export';
import { canReadColumn, isJoinKey, parseQuery, validateQuery } from '@cio/utils/query-language';
import type { TDataQueryResponse, TDataQuerySchemaResponse } from '@cio/utils/validation/data-query';

import { assertOrgAdmin } from '@api/services/v1/shared';
import type { DataQueryPrincipal } from './principal';
import { acquireDataQuerySlot } from './slots';

type Mode = 'query' | 'export';

const MODES = {
  query: { maxRows: DATA_QUERY_LIMITS.maxRows, statementTimeoutMs: DATA_QUERY_LIMITS.statementTimeoutMs },
  export: { maxRows: DATA_QUERY_LIMITS.maxExportRows, statementTimeoutMs: DATA_QUERY_LIMITS.exportStatementTimeoutMs }
} as const;

type QueryRun = {
  columns: CompiledDataQuery['columns'];
  rows: unknown[][];
  truncated: boolean;
  durationMs: number;
};

/** The catalog, with every column the principal cannot read marked `readable: false`. */
export async function getDataQuerySchemaService(principal: DataQueryPrincipal): Promise<TDataQuerySchemaResponse> {
  await assertOrgAdmin(principal.orgId, principal.actorId);

  const datasets = DATA_QUERY_CATALOG.map((dataset) => {
    const columns = dataset.columns.map((column) => {
      const readable = canReadColumn(column, principal.scopes);
      return { name: column.name, type: column.type, class: column.class, readable, deprecated: false };
    });
    const joinKeys = dataset.columns.map((column) => column.name).filter(isJoinKey);
    return { name: dataset.name, columns, joinKeys, deprecated: false };
  });

  return { catalogVersion: DATA_QUERY_CATALOG_VERSION, datasets };
}

/** Parses and checks a query for the principal, so its errors surface before anything runs. */
export function validateDataQuery(principal: DataQueryPrincipal, text: string, mode: Mode, requestedLimit?: number) {
  const { maxRows } = MODES[mode];

  return validateQuery(parseQuery(text), {
    catalog: DATA_QUERY_CATALOG,
    scopes: principal.scopes,
    maxRows,
    requestedLimit,
    // An export without a LIMIT returns every row up to the export cap, not the interactive default.
    defaultRows: mode === 'export' ? maxRows : undefined
  });
}

async function runQuery(
  principal: DataQueryPrincipal,
  text: string,
  mode: Mode,
  requestedLimit?: number,
  signal?: AbortSignal
): Promise<QueryRun> {
  await assertOrgAdmin(principal.orgId, principal.actorId);

  const { maxRows, statementTimeoutMs } = MODES[mode];
  const validated = validateDataQuery(principal, text, mode, requestedLimit);
  const compiled = compileDataQuery(validated, { maxRows, fetchOneMore: true });

  signal?.throwIfAborted();
  const slot = await acquireDataQuerySlot(principal.orgId, statementTimeoutMs);
  const started = performance.now();
  let result: Awaited<ReturnType<typeof runDataQuery>>;
  try {
    result = await runDataQuery(principal.orgId, compiled.query, {
      statementTimeoutMs,
      signal,
      onConnected: slot.renew
    });
  } finally {
    await slot.release();
  }
  const durationMs = Math.round(performance.now() - started);

  const rows = result.rows
    .slice(0, compiled.limit)
    .map((row) => compiled.columns.map((column, index) => toValue(row[`c${index}`], column.type)));

  return { columns: compiled.columns, rows, truncated: result.rows.length > compiled.limit, durationMs };
}

/** Runs a query and returns up to 1,000 rows, saying whether more matched. Aborting `signal` cancels the query. */
export async function runDataQueryService(
  principal: DataQueryPrincipal,
  request: { query: string; limit?: number },
  signal?: AbortSignal
): Promise<TDataQueryResponse> {
  const run = await runQuery(principal, request.query, 'query', request.limit, signal);

  return {
    columns: run.columns,
    rows: run.rows,
    rowCount: run.rows.length,
    truncated: run.truncated,
    durationMs: run.durationMs,
    catalogVersion: DATA_QUERY_CATALOG_VERSION
  };
}

export type DataQueryExport = { csv: string; rowCount: number; truncated: boolean; queryHash: string };

/** Runs a query with the export limits and returns it as CSV. Aborting `signal` cancels the query. */
export async function exportDataQueryService(
  principal: DataQueryPrincipal,
  text: string,
  signal?: AbortSignal
): Promise<DataQueryExport> {
  const run = await runQuery(principal, text, 'export', undefined, signal);

  return {
    csv: toCsv(run),
    rowCount: run.rows.length,
    truncated: run.truncated,
    queryHash: hashDataQuery(text)
  };
}

/** Identifies a query in logs without storing its text. */
export function hashDataQuery(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/**
 * A result value as JSON: timestamps as ISO strings and whole numbers as numbers. Postgres sends bigint and numeric
 * as text so nothing is lost; a whole number past 2^53 stays text for the same reason.
 */
function toValue(value: unknown, type: DataQueryValueType): unknown {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();

  if (type === 'integer' && (typeof value === 'string' || typeof value === 'bigint')) {
    const number = Number(value);
    return Number.isSafeInteger(number) ? number : String(value);
  }
  if (type === 'numeric' && typeof value === 'string') {
    const number = Number(value);
    return Number.isFinite(number) ? number : value;
  }

  return value;
}

/** RFC 4180 CSV with every cell quoted; text that a spreadsheet would run as a formula is defused first. */
function toCsv(run: QueryRun): string {
  const cell = (value: unknown) => {
    const text = value === null ? '' : String(typeof value === 'string' ? neutralizeFormula(value) : value);
    return `"${text.replaceAll('"', '""')}"`;
  };
  const head = run.columns.map((column) => cell(column.name));
  const body = run.rows.map((row) => row.map(cell).join(','));

  return [head.join(','), ...body].join('\r\n') + '\r\n';
}

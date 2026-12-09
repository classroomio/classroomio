/** Limits for Data Query: the language limits the parser and validator enforce, then the per-query database limits. */
export const DATA_QUERY_LIMITS = {
  maxQueryLength: 10_000,
  maxAstNodes: 500,
  maxJoins: 2,
  maxSelectedColumns: 50,
  maxInListValues: 100,
  defaultRows: 100,
  maxRows: 1_000,
  maxExportRows: 50_000,
  statementTimeoutMs: 5_000,
  exportStatementTimeoutMs: 30_000,
  idleInTransactionTimeoutMs: 10_000,
  workMem: '32MB',
  maxConcurrentQueriesPerOrg: 2,
  queriesPerMinutePerKey: 60,
  queriesPerMinutePerDashboardUser: 20,
  exportsPerMinute: 6,
  /** How long QUERY_BUSY asks the caller to wait before trying again. */
  busyRetryAfterSeconds: 2,
  /** How long an export download link works. */
  exportLinkTtlSeconds: 600
} as const;

/** The catalog version: columns are only added within it. JSON responses carry it, CSV exports send it as a header. */
export const DATA_QUERY_CATALOG_VERSION = 'v1';
export const DATA_QUERY_CATALOG_VERSION_HEADER = 'CIO-Catalog-Version';

/** The language limits a query can exceed, as named in `QUERY_LIMIT_EXCEEDED` errors. */
export const DATA_QUERY_LANGUAGE_LIMITS = [
  'queryLength',
  'astNodes',
  'joins',
  'selectedColumns',
  'inListValues',
  'rows'
] as const;
export type DataQueryLanguageLimit = (typeof DATA_QUERY_LANGUAGE_LIMITS)[number];

/** What a catalog column holds, and the kinds of value a query result column can hold. */
export const DATA_QUERY_COLUMN_TYPES = ['uuid', 'text', 'integer', 'numeric', 'boolean', 'timestamp'] as const;
export type DataQueryColumnType = (typeof DATA_QUERY_COLUMN_TYPES)[number];
export const DATA_QUERY_VALUE_TYPES = [...DATA_QUERY_COLUMN_TYPES, 'interval'] as const;
export type DataQueryValueType = (typeof DATA_QUERY_VALUE_TYPES)[number];

/** Column classes: `id` and `basic` need `data:read`; `pii` and `content` need `data:read:pii`. */
export const DATA_QUERY_COLUMN_CLASSES = ['id', 'basic', 'pii', 'content'] as const;
export type DataQueryColumnClass = (typeof DATA_QUERY_COLUMN_CLASSES)[number];

/** Scopes a credential needs to query data: `data:read` for id and basic columns, `data:read:pii` for pii and content. */
export const DATA_QUERY_SCOPES = ['data:read', 'data:read:pii'] as const;
export type DataQueryScope = (typeof DATA_QUERY_SCOPES)[number];

export const DATA_QUERY_ERROR_CODES = [
  'QUERY_PARSE_ERROR',
  'QUERY_INVALID',
  'QUERY_UNKNOWN_DATASET',
  'QUERY_UNKNOWN_COLUMN',
  'QUERY_INVALID_JOIN',
  'QUERY_COLUMN_FORBIDDEN',
  'QUERY_LIMIT_EXCEEDED',
  'QUERY_TIMEOUT',
  'QUERY_BUSY',
  'QUERY_UNAVAILABLE'
] as const;
export type DataQueryErrorCode = (typeof DATA_QUERY_ERROR_CODES)[number];

/** The HTTP status each error is returned with. Only QUERY_UNAVAILABLE is a server fault. */
export const DATA_QUERY_ERROR_STATUS = {
  QUERY_PARSE_ERROR: 400,
  QUERY_INVALID: 400,
  QUERY_UNKNOWN_DATASET: 400,
  QUERY_UNKNOWN_COLUMN: 400,
  QUERY_INVALID_JOIN: 400,
  QUERY_COLUMN_FORBIDDEN: 403,
  QUERY_LIMIT_EXCEEDED: 400,
  QUERY_TIMEOUT: 422,
  QUERY_BUSY: 429,
  QUERY_UNAVAILABLE: 503
} as const satisfies Record<DataQueryErrorCode, number>;

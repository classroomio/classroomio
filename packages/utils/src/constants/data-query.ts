/** Per-query limits for Data Query. The language limits (query length, joins, rows) come with the parser. */
export const DATA_QUERY_LIMITS = {
  statementTimeoutMs: 5_000,
  exportStatementTimeoutMs: 30_000,
  idleInTransactionTimeoutMs: 10_000,
  workMem: '32MB'
} as const;

/** The organization and query a stored list was loaded with. `query` is `''` for the unfiltered list. */
export interface ListScope {
  orgId: string;
  query: string;
}

/** True when a stored list was loaded for the wanted organization and query, even if it came back empty. */
export function isListFor(scope: ListScope | null, wanted: ListScope): boolean {
  if (!wanted.orgId || !scope) return false;

  return scope.orgId === wanted.orgId && scope.query === wanted.query;
}

/**
 * True when a stored list was loaded for the wanted organization and query and
 * holds rows, so a reader can render it instead of fetching the same data again.
 */
export function canReuseList(scope: ListScope | null, wanted: ListScope, rowCount: number): boolean {
  return rowCount > 0 && isListFor(scope, wanted);
}

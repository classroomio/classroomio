import { DataQueryError } from '@cio/db/queries/data-query';
import { DATA_QUERY_ERROR_STATUS, DATA_QUERY_LIMITS } from '@cio/utils/constants/data-query';
import { QueryLanguageError } from '@cio/utils/query-language';
import type { TDataQueryErrorResponse } from '@cio/utils/validation/data-query';

export type DataQueryErrorReply = {
  body: TDataQueryErrorResponse;
  status: (typeof DATA_QUERY_ERROR_STATUS)[keyof typeof DATA_QUERY_ERROR_STATUS];
};

/**
 * The typed reply for a query language or data query error, or null for any other error, which the caller answers
 * with its generic handler. Neither error carries Postgres text: their messages quote only the query and the catalog.
 */
export function toDataQueryErrorReply(error: unknown): DataQueryErrorReply | null {
  if (error instanceof QueryLanguageError) {
    const body = Object.fromEntries(
      Object.entries(error.toJSON()).filter(([, value]) => value !== undefined)
    ) as TDataQueryErrorResponse;

    return { body, status: DATA_QUERY_ERROR_STATUS[error.code] };
  }

  if (error instanceof DataQueryError) {
    const body: TDataQueryErrorResponse = { success: false, error: error.message, code: error.code };
    if (error.code === 'QUERY_BUSY') body.retryAfterSeconds = DATA_QUERY_LIMITS.busyRetryAfterSeconds;

    return { body, status: DATA_QUERY_ERROR_STATUS[error.code] };
  }

  return null;
}

import { resolver, type ResolverReturnType } from 'hono-openapi';

import { DATA_QUERY_CATALOG_VERSION_HEADER } from '@cio/utils/constants/data-query';
import { ZDataQueryErrorResponse } from '@cio/utils/validation/data-query';

export const DATA_QUERY_TAG = 'Data Query';

/** Responses depend on the credential, not just the URL, so no cache may store them. */
export const DATA_QUERY_CACHE_CONTROL = 'private, no-store';

const ErrorSchema: ResolverReturnType = resolver(ZDataQueryErrorResponse);

const typedError = (description: string) => ({
  description,
  content: { 'application/json': { schema: ErrorSchema } }
});

export const dataQueryErrorResponses = {
  400: typedError('The query does not parse, names something outside the catalog, or goes over a limit'),
  401: { description: 'Missing or invalid API key, or the key has no actor' },
  403: typedError(
    'Missing the data:read scope, a Zapier key, the key creator is not an org admin, or a column needs data:read:pii (QUERY_COLUMN_FORBIDDEN)'
  ),
  422: typedError('The query ran past its time limit (QUERY_TIMEOUT); add a date filter or aggregate'),
  429: typedError('Two queries are already running for the organization (QUERY_BUSY), or the rate limit was hit'),
  503: typedError('Data queries are unavailable right now (QUERY_UNAVAILABLE), or the rate limit could not be checked')
};

export const DATA_QUERY_CSV_RESPONSE = {
  description: `The rows as CSV, with the ${DATA_QUERY_CATALOG_VERSION_HEADER} header`,
  headers: {
    [DATA_QUERY_CATALOG_VERSION_HEADER]: { description: 'The catalog version', schema: { type: 'string' as const } },
    'CIO-Truncated': { description: 'true when more rows matched than the export returns', schema: { type: 'string' as const } }
  },
  content: { 'text/csv': { schema: { type: 'string' as const } } }
};

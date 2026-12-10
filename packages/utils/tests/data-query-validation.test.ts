import { describe, expect, it } from 'vitest';

import { DATA_QUERY_ERROR_CODES, DATA_QUERY_ERROR_STATUS, DATA_QUERY_LIMITS } from '../src/constants/data-query';
import { parseQuery, validateQuery } from '../src/query-language';
import { ZDataQueryErrorResponse, ZDataQueryExportRequest, ZDataQueryRequest } from '../src/validation/data-query';
import { CATALOG } from './fixtures/data-query-catalog';

describe('data query request schemas', () => {
  it('accepts a query with or without a limit', () => {
    expect(ZDataQueryRequest.parse({ query: 'SELECT title FROM courses' })).toEqual({
      query: 'SELECT title FROM courses'
    });
    expect(ZDataQueryRequest.parse({ query: 'SELECT title FROM courses', limit: 10 }).limit).toBe(10);
  });

  it('rejects an empty query, and a limit that is not a positive integer', () => {
    expect(ZDataQueryRequest.safeParse({ query: '   ' }).success).toBe(false);
    expect(ZDataQueryRequest.safeParse({ query: 'SELECT 1', limit: 0 }).success).toBe(false);
    expect(ZDataQueryRequest.safeParse({ query: 'SELECT 1', limit: 1.5 }).success).toBe(false);
    expect(ZDataQueryExportRequest.safeParse({}).success).toBe(false);
  });

  it('leaves the length and row limits to the language, which names them in QUERY_LIMIT_EXCEEDED', () => {
    const long = `SELECT title FROM courses WHERE title = '${'x'.repeat(DATA_QUERY_LIMITS.maxQueryLength)}'`;

    expect(ZDataQueryRequest.safeParse({ query: long, limit: DATA_QUERY_LIMITS.maxRows + 1 }).success).toBe(true);
  });
});

describe('data query error statuses', () => {
  it('gives every error code a status', () => {
    expect(Object.keys(DATA_QUERY_ERROR_STATUS).sort()).toEqual([...DATA_QUERY_ERROR_CODES].sort());
  });

  it.each([
    ['QUERY_PARSE_ERROR', 400],
    ['QUERY_INVALID', 400],
    ['QUERY_COLUMN_FORBIDDEN', 403],
    ['QUERY_BUSY', 429],
    ['QUERY_UNAVAILABLE', 503]
  ] as const)('returns %s with HTTP %i', (code, status) => {
    expect(DATA_QUERY_ERROR_STATUS[code]).toBe(status);
  });

  it('describes a type error as QUERY_INVALID with its line and column', () => {
    let body: unknown;
    try {
      validateQuery(parseQuery('SELECT title FROM courses\nWHERE cost = true'), {
        catalog: CATALOG,
        scopes: ['data:read'],
        maxRows: 1000
      });
    } catch (error) {
      body = JSON.parse(JSON.stringify(error));
    }

    expect(ZDataQueryErrorResponse.parse(body)).toMatchObject({
      success: false,
      code: 'QUERY_INVALID',
      line: 2,
      column: 12
    });
  });

  it('returns only QUERY_UNAVAILABLE as a server error', () => {
    const serverErrors = DATA_QUERY_ERROR_CODES.filter((code) => DATA_QUERY_ERROR_STATUS[code] >= 500);

    expect(serverErrors).toEqual(['QUERY_UNAVAILABLE']);
  });
});

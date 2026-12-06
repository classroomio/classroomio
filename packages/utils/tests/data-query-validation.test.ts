import { describe, expect, it } from 'vitest';

import { DATA_QUERY_LIMITS } from '../src/constants/data-query';
import { ZDataQueryExportRequest, ZDataQueryRequest } from '../src/validation/data-query';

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

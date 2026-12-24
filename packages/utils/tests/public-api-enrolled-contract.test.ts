import * as z from 'zod';
import { describe, expect, it } from 'vitest';

import { ZPublicApiEnrolledQuery } from '../src/validation/public-api';

describe('public API enrolled request contract', () => {
  it('ZPublicApiEnrolledQuery keeps its published shape', () => {
    expect(z.toJSONSchema(ZPublicApiEnrolledQuery, { io: 'input', unrepresentable: 'any' })).toMatchSnapshot();
  });

  it('defaults to every unfinished item, most recently active first, and leaves the order to the sort', () => {
    expect(ZPublicApiEnrolledQuery.parse({})).toEqual({
      page: 1,
      limit: 20,
      status: 'all',
      kind: 'all',
      sort: 'recent'
    });
  });

  it('accepts each sort and direction, and refuses a completed status', () => {
    for (const sort of ['recent', 'name', 'progress', 'enrolled', 'due']) {
      expect(ZPublicApiEnrolledQuery.safeParse({ sort, order: 'asc' }).success).toBe(true);
    }

    expect(ZPublicApiEnrolledQuery.safeParse({ sort: 'deadline' }).success).toBe(false);
    expect(ZPublicApiEnrolledQuery.safeParse({ order: 'sideways' }).success).toBe(false);
    expect(ZPublicApiEnrolledQuery.safeParse({ status: 'completed' }).success).toBe(false);
    expect(ZPublicApiEnrolledQuery.safeParse({ limit: '101' }).success).toBe(false);
  });
});

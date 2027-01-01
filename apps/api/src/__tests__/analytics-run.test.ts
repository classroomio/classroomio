import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

import { runAnalyticsQuery } from '@cio/db/queries/analytics';
import { ANALYTICS_LIMITS } from '@cio/utils/constants/analytics';
import { ZAnalyticsQuerySpec } from '@cio/utils/validation/analytics';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const COHORT_ID = '22222222-2222-4222-8222-222222222222';

const scope = { orgId: ORG_ID, type: 'cohort' as const, id: COHORT_ID };
const spec = ZAnalyticsQuerySpec.parse({
  source: 'student',
  measures: [{ metric: 'rows', agg: 'count' }],
  limit: 10,
  page: 2
});

const dialect = new PgDialect();

function isTimeoutStatement(query: SQL): boolean {
  return dialect.sqlToQuery(query).sql.includes(`set_config('statement_timeout'`);
}

/** A client double whose `transaction` runs inline and whose analytics statements are answered by `answer`. */
function createClient(answer: (call: number) => Promise<Array<Record<string, unknown>>>) {
  const timeouts: unknown[] = [];
  let analyticsCalls = 0;
  let transactions = 0;

  type ClientDouble = {
    execute: (query: SQL) => Promise<Array<Record<string, unknown>>>;
    transaction: <T>(run: (tx: ClientDouble) => Promise<T>) => Promise<T>;
  };

  const client: ClientDouble = {
    execute: async (query: SQL) => {
      if (isTimeoutStatement(query)) {
        timeouts.push(dialect.sqlToQuery(query).params[0]);

        return [];
      }

      analyticsCalls += 1;

      return answer(analyticsCalls);
    },
    transaction: async <T>(run: (tx: ClientDouble) => Promise<T>) => {
      transactions += 1;

      return run(client);
    }
  };

  return {
    client,
    timeouts,
    analyticsCalls: () => analyticsCalls,
    transactions: () => transactions
  };
}

describe('runAnalyticsQuery', () => {
  it('keeps the total when the requested page is past the end', async () => {
    const results: Array<Array<Record<string, unknown>>> = [[], [{ __total: 7 }]];
    const double = createClient(async (call) => results[call - 1] ?? []);

    const result = await runAnalyticsQuery(spec, { scope, orderedItems: [] }, double.client as never);

    expect(result.rows).toEqual([]);
    expect(result.total).toBe(7);
    expect(double.analyticsCalls()).toBe(2);
  });

  it('does not run a second query for an empty first page', async () => {
    const double = createClient(async () => []);

    const result = await runAnalyticsQuery({ ...spec, page: 1 }, { scope, orderedItems: [] }, double.client as never);

    expect(result.total).toBe(0);
    expect(double.analyticsCalls()).toBe(1);
  });

  it('falls back to zero when the count query fails', async () => {
    const double = createClient(async (call) => {
      if (call === 2) throw new Error('count failed');

      return [];
    });

    const result = await runAnalyticsQuery(spec, { scope, orderedItems: [] }, double.client as never);

    expect(result.total).toBe(0);
  });

  it('runs the count in a savepoint of the same transaction, under the default statement timeout', async () => {
    const results: Array<Array<Record<string, unknown>>> = [[], [{ __total: 3 }]];
    const double = createClient(async (call) => results[call - 1] ?? []);

    await runAnalyticsQuery(spec, { scope, orderedItems: [] }, double.client as never);

    expect(double.transactions()).toBe(2);
    expect(double.timeouts).toEqual([`${ANALYTICS_LIMITS.statementTimeoutMs}ms`]);
    expect(double.analyticsCalls()).toBe(2);
  });

  it('rethrows a count that hits the statement timeout', async () => {
    const timeout = Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' });
    const double = createClient(async (call) => {
      if (call === 2) throw timeout;

      return [];
    });

    await expect(runAnalyticsQuery(spec, { scope, orderedItems: [] }, double.client as never)).rejects.toThrow(
      /statement timeout/
    );
  });

  it('uses the statement timeout the caller passes', async () => {
    const double = createClient(async () => []);

    await runAnalyticsQuery({ ...spec, page: 1 }, { scope, orderedItems: [] }, double.client as never, {
      statementTimeoutMs: 250
    });

    expect(double.timeouts).toEqual(['250ms']);
  });
});

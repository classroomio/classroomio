import { sql, type SQL } from 'drizzle-orm';

import type { AnalyticsCompileContext } from './types';

/** Start of a window covering today and the `days - 1` days before it. */
export function daysAgoStart(days: number): SQL {
  return sql`(CURRENT_DATE - ${days - 1}::int)::timestamptz`;
}

/**
 * Start of the period KPI changes compare against: the selected range, or the last 7 days under All time.
 */
export function periodStartSql(context: AnalyticsCompileContext): SQL {
  return daysAgoStart(context.periodDays);
}

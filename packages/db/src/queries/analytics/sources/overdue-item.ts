import { sql } from 'drizzle-orm';
import { ANALYTICS_OVERDUE_KINDS } from '@cio/utils/constants/analytics';

import type { AnalyticsSourceDefinition } from '../types';
import {
  baseColumn,
  idDimension,
  numberMetric,
  predicateFilter,
  rowsMetric,
  scopePushdownFilters,
  textMetric,
  valueMetric
} from './helpers';

/** One row per learner and overdue goal, compliance cycle, exercise or learning path course. */
export const overdueItemSource: AnalyticsSourceDefinition = {
  id: 'overdue_item',
  scopeTypes: ['cohort', 'course', 'org', 'path'],
  build: () => sql`SELECT * FROM overdue_row`,
  dimensions: {
    item: { valueType: 'text', key: baseColumn('item_key') },
    student: idDimension('profile_id', 'fullname'),
    cohort: idDimension('cohort_id', 'cohort_name'),
    overdue_kind: { valueType: 'text', key: baseColumn('kind') }
  },
  metrics: {
    rows: rowsMetric,
    name: textMetric('fullname'),
    email: textMetric('email'),
    kind: textMetric('kind'),
    title: textMetric('item_title'),
    course_titles: textMetric('course_titles'),
    due_at: valueMetric('datetime', 'due_at'),
    days_overdue: numberMetric('days_overdue'),
    assignment_id: valueMetric('id', 'assignment_id')
  },
  filters: {
    ...scopePushdownFilters,
    overdue_kind: predicateFilter('kind', 'text', ['eq'], ANALYTICS_OVERDUE_KINDS)
  },
  searchColumns: [baseColumn('fullname'), baseColumn('email')]
};

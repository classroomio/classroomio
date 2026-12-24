import {
  cohortHealth,
  expandNeedsSegmentSwitcher,
  type AnalyticsDrilldown,
  type AnalyticsDrilldownFacet
} from '@cio/utils/analytics';
import {
  ANALYTICS_DEFAULT_PERIOD_DAYS,
  ANALYTICS_LIMITS,
  ANALYTICS_RANGE_DAYS,
  ANALYTICS_RANGES,
  ANALYTICS_THRESHOLDS,
  type TAnalyticsRange,
  type TAnalyticsStatus
} from '@cio/utils/constants/analytics';
import { QUESTION_TIME_MIN_STUDENTS } from '@cio/utils/constants/question-time';
import { questionTimeLabel } from '$features/course/utils/question-time-utils';

import type {
  DonutSegment,
  DrilldownSegment,
  DrilldownSegmentSet,
  HbarItem,
  AnalyticsCell,
  AnalyticsChartPoint,
  AnalyticsCohortOption,
  AnalyticsColumn,
  AnalyticsCourseStructure,
  AnalyticsDashboard,
  AnalyticsFilter,
  AnalyticsKpiContext,
  AnalyticsKpiDisplay,
  AnalyticsPageState,
  AnalyticsPillTone,
  AnalyticsRangeOption,
  AnalyticsResult,
  AnalyticsRow,
  AnalyticsScopeCourse,
  AnalyticsScopeRef,
  AnalyticsScopeSummary,
  PlanSeatUsage,
  AnalyticsScopeType,
  AnalyticsSelection,
  AnalyticsSpec,
  AnalyticsStructureItem,
  AnalyticsTitleVars,
  AnalyticsTone,
  AnalyticsTrend,
  AnalyticsWidget,
  AnalyticsWidgetContext,
  StudentExerciseCell,
  StudentExportHeaders,
  StudentFilters,
  StudentRefFilters,
  StudentSort,
  StudentUrlFilters,
  ScopeEmptyAction,
  ScopeEmptyState,
  SeatUsage,
  SelectedStudent,
  TableSort,
  WidgetEmptyState
} from './types';

type Translate = (key: string, vars?: Record<string, string | number>) => string;

export { SELF_LOADING_WIDGET_IDS } from '@cio/utils/analytics';

export const NO_COHORT_SERIES_KEY = 'none';

export const WIDGET_SPAN_CLASS: Record<number, string> = {
  4: 'lg:col-span-4',
  5: 'lg:col-span-5',
  6: 'lg:col-span-6',
  7: 'lg:col-span-7',
  8: 'lg:col-span-8',
  9: 'lg:col-span-9',
  10: 'lg:col-span-10',
  11: 'lg:col-span-11',
  12: 'lg:col-span-12'
};

const GRID_COLUMNS = 12;

/**
 * Each widget's span once packed in order on the 12-column grid: the last widget of a row that is not full widens
 * to fill it, so hidden widgets never leave a hole.
 */
export function fillRowSpans(widgets: readonly AnalyticsWidget[]): Map<string, number> {
  const spans = new Map<string, number>();
  let rowWidgetId: string | null = null;
  let rowWidth = 0;

  const closeRow = () => {
    if (rowWidgetId === null) return;

    spans.set(rowWidgetId, (spans.get(rowWidgetId) ?? 0) + GRID_COLUMNS - rowWidth);
    rowWidgetId = null;
    rowWidth = 0;
  };

  for (const widget of widgets) {
    if (rowWidth + widget.span > GRID_COLUMNS) closeRow();

    spans.set(widget.id, widget.span);
    rowWidgetId = widget.id;
    rowWidth += widget.span;
  }
  closeRow();

  return spans;
}

export const ANALYTICS_COLORS = {
  primary: 'var(--primary)',
  success: 'var(--success)',
  danger: 'var(--destructive)',
  warning: 'oklch(0.834174 0.1413 83.88374)',
  muted: 'oklch(0.503 0.032 265.21)',
  purple: 'oklch(0.58 0.2 305)',
  teal: 'oklch(0.65 0.12 190)',
  pink: 'oklch(0.62 0.2 350)',
  orange: 'oklch(0.68 0.19 45)',
  indigo: 'oklch(0.55 0.22 275)',
  slate: 'oklch(0.55 0.03 250)',
  band: 'color-mix(in srgb, var(--primary) 25%, transparent)',
  neutral: 'var(--muted-foreground)'
} as const;

export const SERIES_COLORS = [
  ANALYTICS_COLORS.primary,
  ANALYTICS_COLORS.success,
  ANALYTICS_COLORS.warning,
  ANALYTICS_COLORS.purple,
  ANALYTICS_COLORS.teal,
  ANALYTICS_COLORS.pink,
  ANALYTICS_COLORS.orange,
  ANALYTICS_COLORS.indigo,
  ANALYTICS_COLORS.danger
] as const;

const GROUPED_BAR_MAX_WIDTH = 40;
const GROUPED_BAR_MIN_PADDING = 0.2;
const GROUPED_BAR_MAX_PADDING = 0.9;

export const GROUPED_BAR_GAP = 0.08;

/**
 * Band padding for a grouped bar chart that keeps every bar at most 40px wide, so a page with few categories, or a
 * full-width card, doesn't stretch the bars. Padding grows with spare width and never drops below the default.
 */
export function groupedBandPadding(plotWidth: number, groupCount: number, seriesCount: number): number {
  if (plotWidth <= 0 || groupCount === 0 || seriesCount === 0) return GROUPED_BAR_MIN_PADDING;

  const widestGroup = (GROUPED_BAR_MAX_WIDTH * (seriesCount + GROUPED_BAR_GAP)) / (1 - GROUPED_BAR_GAP);
  const padding = (plotWidth - widestGroup * groupCount) / (plotWidth + widestGroup);

  return Math.min(GROUPED_BAR_MAX_PADDING, Math.max(GROUPED_BAR_MIN_PADDING, padding));
}

export const TONE_COLORS: Record<AnalyticsTone, string> = {
  success: ANALYTICS_COLORS.success,
  info: ANALYTICS_COLORS.primary,
  warning: ANALYTICS_COLORS.warning,
  danger: ANALYTICS_COLORS.danger,
  muted: ANALYTICS_COLORS.muted
};

export const STATUS_COLORS: Record<TAnalyticsStatus, string> = {
  at_risk: ANALYTICS_COLORS.danger,
  lagging: ANALYTICS_COLORS.warning,
  on_track: ANALYTICS_COLORS.success,
  completed: ANALYTICS_COLORS.primary
};

export function cycleColor(index: number, palette: readonly string[] = SERIES_COLORS): string {
  const cycle = Math.floor(index / palette.length);
  const baseColor = palette[index % palette.length];
  if (cycle === 0) return baseColor;

  const isLight = cycle % 2 === 1;
  const pass = Math.floor((cycle - 1) / 2);
  const mixTarget = isLight ? 'white' : 'black';
  const startWeight = isLight ? 58 : 54;
  const weight = Number((startWeight / (1 + pass * 0.35)).toFixed(2));

  return `color-mix(in oklch, ${baseColor} ${weight}%, ${mixTarget})`;
}

export const FIRST_PAGE: AnalyticsPageState = { page: 1, sort: null };

/**
 * The widget that shows the page controls for a page group: its first table, else its first widget. The group's
 * other widgets follow that page.
 */
export function pagerOwnerId(widgets: readonly AnalyticsWidget[], pageGroup: string): string | null {
  const members = widgets.filter((widget) => widget.pageGroup === pageGroup);
  const table = members.find((widget) => widget.viz === 'table');

  return (table ?? members[0])?.id ?? null;
}

/** The distinct page groups the given widgets page through. */
export function pageGroupsOf(widgets: readonly AnalyticsWidget[]): string[] {
  const groups = new Set<string>();

  for (const widget of widgets) {
    if (widget.pageGroup) groups.add(widget.pageGroup);
  }

  return [...groups];
}

/**
 * The page to fall back to when the requested page came back empty. Always steps at least one page back, so a
 * result set that shrinks between requests cannot send the caller back to the page it just emptied.
 */
export function pageAfterEmptyResult(page: number, total: number, perPage: number): number {
  const pageSize = perPage > 0 ? perPage : 1;
  const lastPage = Math.max(1, Math.ceil(total / pageSize));

  return Math.max(1, Math.min(page - 1, lastPage));
}

/**
 * True for a card that stays as of now while a range is selected. Its Now tag says so.
 */
export function isNowCard(widget: AnalyticsWidget, range: TAnalyticsRange): boolean {
  return range !== 'all' && !widget.usesRange;
}

/**
 * Whether a range fits inside a plan's history limit. A null limit means every range fits.
 */
export function isRangeWithinDays(range: TAnalyticsRange, maxDays: number | null): boolean {
  if (maxDays === null) return true;

  const days = ANALYTICS_RANGE_DAYS[range];

  return days !== null && days <= maxDays;
}

/**
 * Returns the widest range inside the limit, keeping a range that already fits.
 */
export function clampRangeToDays(range: TAnalyticsRange, maxDays: number | null): TAnalyticsRange {
  if (isRangeWithinDays(range, maxDays)) return range;

  const allowed = ANALYTICS_RANGES.filter((candidate) => isRangeWithinDays(candidate, maxDays));

  return allowed.at(-1) ?? '7d';
}

export function rangeOptions(translate: Translate, maxDays: number | null = null): AnalyticsRangeOption[] {
  return ANALYTICS_RANGES.map((range) => ({
    value: range,
    label: translate(`common.range.${range}`),
    locked: !isRangeWithinDays(range, maxDays)
  }));
}

export function focusCourse(dashboard: AnalyticsDashboard, selection: AnalyticsSelection): AnalyticsScopeCourse | null {
  if (dashboard.scope.type === 'course') return dashboard.scope.courses[0] ?? null;

  return scopeCourse(dashboard, selection.courseId);
}

export function scopeCourse(
  dashboard: AnalyticsDashboard | null,
  courseId: string | null
): AnalyticsScopeCourse | null {
  return dashboard?.scope.courses.find((course) => course.id === courseId) ?? null;
}

export function canReturnToAllCourses(dashboardCourseId: string | null, sheetCourseId: string | null): boolean {
  return dashboardCourseId === null && sheetCourseId !== null;
}

export function focusStructure(
  dashboard: AnalyticsDashboard | null,
  selection: AnalyticsSelection
): AnalyticsCourseStructure | undefined {
  if (!dashboard) return undefined;

  const course = focusCourse(dashboard, selection);

  return course ? dashboard.structures[course.id] : undefined;
}

export function widgetTitleVars(
  dashboard: AnalyticsDashboard,
  selection: AnalyticsSelection,
  _translate: Translate
): AnalyticsTitleVars {
  const course = focusCourse(dashboard, selection);
  const structure = course ? dashboard.structures[course.id] : undefined;
  const exercise = structure?.items.find((item) => item.id === selection.exerciseId);

  return {
    course: course?.title ?? '',
    exercise: exercise?.title ?? ''
  };
}

export function cleanWidgetTitle(title: string): string {
  return title.replace(/,\s*$/, '').trim();
}

export function widgetTitle(
  widget: AnalyticsWidget,
  dashboard: AnalyticsDashboard | null,
  selection: AnalyticsSelection,
  translate: Translate
): string {
  const vars = dashboard ? widgetTitleVars(dashboard, selection, translate) : undefined;
  const rawTitle = translate(widget.titleKey, vars);

  return cleanWidgetTitle(rawTitle);
}

const SCOPE_PEOPLE_HREF: Record<Exclude<AnalyticsScopeSummary['type'], 'org'>, (scopeId: string) => string> = {
  cohort: (scopeId) => `/cohorts/${scopeId}/people`,
  course: (scopeId) => `/courses/${scopeId}/people`,
  path: (scopeId) => `/paths/${scopeId}/people`
};

/**
 * The empty state for a dashboard whose scope has no students: what is missing, and the pages that fix it.
 */
export function scopeEmptyState(summary: AnalyticsScopeSummary, orgSlug: string | null): ScopeEmptyState {
  const descriptionKey =
    summary.pendingCount > 0 ? 'analytics.scope_empty.pending' : `analytics.scope_empty.description.${summary.type}`;
  const titleKey = `analytics.scope_empty.title.${summary.type}`;

  if (summary.type === 'org') {
    const addStudents = orgSlug
      ? { href: `/org/${orgSlug}/audience`, labelKey: 'analytics.scope_empty.add_students' }
      : null;

    return { titleKey, descriptionKey, actions: addStudents ? [addStudents] : [] };
  }

  const peopleHref = SCOPE_PEOPLE_HREF[summary.type](summary.id);
  const invite = { href: peopleHref, labelKey: 'analytics.scope_empty.invite_students' };
  if (summary.type === 'cohort' && summary.courses.length === 0) {
    const addCourses = { href: `/cohorts/${summary.id}/courses`, labelKey: 'analytics.scope_empty.add_courses' };

    return {
      titleKey,
      descriptionKey: 'analytics.scope_empty.description.cohort_no_courses',
      actions: [addCourses, invite]
    };
  }

  return { titleKey, descriptionKey, actions: [invite] };
}

export function hasNoStudents(dashboard: AnalyticsDashboard | null): dashboard is AnalyticsDashboard {
  return dashboard !== null && dashboard.scope.studentCount === 0;
}

export function visibleExerciseColumns(
  structure: AnalyticsCourseStructure | undefined,
  attemptedByExercise: ReadonlyMap<string, number>
): AnalyticsStructureItem[] {
  return (structure?.items ?? []).filter(
    (item) =>
      item.type === 'EXERCISE' && (!item.isLocked || item.isPassRequired || (attemptedByExercise.get(item.id) ?? 0) > 0)
  );
}

export function attemptedByExercise(result: AnalyticsResult | null): Map<string, number> {
  const attempted = new Map<string, number>();

  for (const row of result?.rows ?? []) {
    const exerciseId = textCell(row, 'exercise_id');
    if (!exerciseId) continue;

    attempted.set(exerciseId, numberCell(row, 'is_attempted__count_if') ?? 0);
  }

  return attempted;
}

export function numberCell(row: AnalyticsRow | undefined, key: string): number | null {
  const value = row?.[key];

  return typeof value === 'number' ? value : null;
}

export function textCell(row: AnalyticsRow | undefined, key: string): string | null {
  const value = row?.[key];

  return typeof value === 'string' ? value : null;
}

export function formatPercent(value: AnalyticsCell | undefined): string {
  return typeof value === 'number' ? `${Math.round(value)}%` : '–';
}

export function latestScore(result: AnalyticsResult): number | null {
  const scores = result.rows
    .map((row) => numberCell(row, 'best_score_pct__value'))
    .filter((score): score is number => score !== null);

  return scores.at(-1) ?? null;
}

export function formatCount(value: AnalyticsCell | undefined): string {
  return typeof value === 'number' ? Math.round(value).toLocaleString() : '–';
}

export function percentOf(part: number | null, whole: number | null): number | null {
  if (part === null || !whole) return null;

  return (part / whole) * 100;
}

export function donutTotal(segments: readonly DonutSegment[]): number {
  return segments.reduce((sum, segment) => sum + segment.value, 0);
}

/**
 * The 1-based positions of the students on screen, for "Showing 11–20 of 57".
 */
export function studentPageRange(page: number, rowCount: number): { from: number; to: number } {
  const from = (page - 1) * ANALYTICS_LIMITS.studentsPageSize + 1;

  return { from, to: from + Math.max(0, rowCount - 1) };
}

export function studentFooterLabel(
  input: {
    pageCount: number;
    total: number;
    count: number;
    from: number;
    to: number;
    scopeType: string;
  },
  translate: Translate
): string | null {
  const scope =
    input.scopeType === 'course' || input.scopeType === 'org' || input.scopeType === 'path'
      ? input.scopeType
      : 'cohort';
  const isFiltered = input.total < input.count;

  if (input.pageCount > 1) {
    return isFiltered
      ? translate(`analytics.students.showing.${scope}`, {
          from: input.from,
          to: input.to,
          total: input.total,
          count: input.count
        })
      : translate(`analytics.students.showing_paged.${scope}`, {
          from: input.from,
          to: input.to,
          count: input.count
        });
  }

  if (isFiltered) {
    return translate(`analytics.students.showing_filtered.${scope}`, {
      total: input.total,
      count: input.count
    });
  }

  return null;
}

export function widgetPaginationTarget(pageGroup: string, scopeType?: AnalyticsScopeType): string | null {
  if (pageGroup.startsWith('cohorts')) {
    return scopeType === 'course' ? 'cohorts_course' : 'cohorts_org';
  }

  if (pageGroup.startsWith('courses')) {
    if (scopeType === 'cohort') return 'courses_cohort';

    return scopeType === 'path' ? 'courses_path' : 'courses_org';
  }

  if (pageGroup.startsWith('paths')) {
    return 'paths_org';
  }

  if (pageGroup.startsWith('sections')) {
    return 'sections_course';
  }

  if (pageGroup.startsWith('overdue')) {
    return scopeType === 'path' ? 'overdue_path' : 'overdue_cohort';
  }

  return null;
}

export function widgetPaginationLabel(
  input: {
    pageGroup: string;
    from: number;
    to: number;
    total: number;
    scopeType?: AnalyticsScopeType;
  },
  translate: Translate
): string {
  const target = widgetPaginationTarget(input.pageGroup, input.scopeType);
  if (target) {
    return translate(`analytics.pagination.${target}`, {
      from: input.from,
      to: input.to,
      total: input.total
    });
  }

  return translate('analytics.pagination.showing', {
    from: input.from,
    to: input.to,
    total: input.total
  });
}

/**
 * "Now at" for a student in a course: "Finished" once done, else the section (or item) they reached.
 */
export function nowAtLabel(progressPct: number | null, title: string | null, translate: Translate): string {
  if (progressPct !== null && progressPct >= 100) return translate('analytics.finished');

  return title ?? '–';
}

/**
 * Green when every pass-mark exercise is passed, red while one is graded below its mark, muted otherwise.
 */
export function exercisesPassedTone(passed: number, total: number, stillToPass: number): AnalyticsTone {
  if (total > 0 && passed >= total) return 'success';

  return stillToPass > 0 ? 'danger' : 'muted';
}

/**
 * The prototype's heat scale: green at 70% and above, amber from 50%, red below.
 */
export function scoreTone(scorePct: number | null): AnalyticsTone {
  if (scorePct === null) return 'muted';

  if (scorePct >= ANALYTICS_THRESHOLDS.heatGoodPct) return 'success';

  if (scorePct >= ANALYTICS_THRESHOLDS.heatWarnPct) return 'warning';

  return 'danger';
}

export function dropoffTone(completionPct: number | null): AnalyticsTone {
  if (completionPct === null) return 'muted';

  if (completionPct < ANALYTICS_THRESHOLDS.dropoffBadPct) return 'danger';

  return completionPct < ANALYTICS_THRESHOLDS.dropoffWarnPct ? 'warning' : 'info';
}

export function passTone(scorePct: number | null, passMark: number | null): AnalyticsTone {
  if (scorePct === null || passMark === null) return scoreTone(scorePct);

  return scorePct >= passMark ? 'success' : 'danger';
}

export const TONE_CELL_CLASS: Record<AnalyticsTone, string> = {
  success: 'bg-green-50 text-green-700 dark:bg-green-950/30 dark:text-green-400',
  info: 'bg-blue-50 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400',
  warning: 'bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-400',
  danger: 'bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400',
  muted: 'bg-transparent ui:text-muted-foreground'
};

export const STATUS_PILL_TONE: Record<TAnalyticsStatus, AnalyticsPillTone> = {
  on_track: 'ok',
  lagging: 'lag',
  at_risk: 'risk',
  completed: 'done'
};

export const STATUS_DISPLAY_ORDER: readonly TAnalyticsStatus[] = ['on_track', 'lagging', 'at_risk', 'completed'];

export function isAnalyticsStatus(value: AnalyticsCell | undefined): value is TAnalyticsStatus {
  return value === 'at_risk' || value === 'lagging' || value === 'on_track' || value === 'completed';
}

export { cohortHealth };

export type CohortHealth = TAnalyticsStatus;

export function toHealthSegments(result: AnalyticsResult, translate: Translate): DonutSegment[] {
  const studentsByHealth = new Map<CohortHealth, number>();

  for (const row of result.rows) {
    const health = cohortHealth(row);
    if (!health) continue;

    const students = numberCell(row, 'students__value') ?? 0;
    studentsByHealth.set(health, (studentsByHealth.get(health) ?? 0) + students);
  }

  return STATUS_DISPLAY_ORDER.flatMap((health) => {
    const value = studentsByHealth.get(health);
    if (!value) return [];

    const label = translate(`analytics.status.${health}`);

    return [{ key: health, label, value, color: STATUS_COLORS[health] }];
  });
}

const PATH_STATUS_SEGMENTS = [
  { key: 'not_started', measure: 'not_started_students__sum', color: ANALYTICS_COLORS.muted },
  { key: 'in_progress', measure: 'in_progress_students__sum', color: ANALYTICS_COLORS.warning },
  { key: 'completed', measure: 'completed_students__sum', color: ANALYTICS_COLORS.primary }
] as const;

/** Learning path students split by path status, summed over every path in the result. */
export function toPathStatusSegments(result: AnalyticsResult, translate: Translate): DonutSegment[] {
  return PATH_STATUS_SEGMENTS.flatMap(({ key, measure, color }) => {
    const value = result.rows.reduce((total, row) => total + (numberCell(row, measure) ?? 0), 0);
    if (!value) return [];

    return [{ key, label: translate(`analytics.path_status.${key}`), value, color }];
  });
}

export function formatUpdatedAgo(generatedAt: string | null, now: number, translate: Translate): string {
  if (!generatedAt) return '';

  const seconds = Math.max(0, Math.round((now - Date.parse(generatedAt)) / 1000));
  if (seconds < 60) return translate('analytics.updated_seconds_ago', { count: seconds });

  return translate('analytics.updated_minutes_ago', { count: Math.floor(seconds / 60) });
}

export function oldestGeneratedAt(results: ReadonlyArray<AnalyticsResult | null>): string | null {
  const timestamps = results.flatMap((result) => (result ? [result.generatedAt] : []));
  if (timestamps.length === 0) return null;

  return timestamps.reduce((oldest, timestamp) => (Date.parse(timestamp) < Date.parse(oldest) ? timestamp : oldest));
}

const BUCKET_TRANSLATION_PREFIX: Record<string, string> = {
  progress_bucket_25: 'analytics.buckets.progress',
  score_bucket_10: 'analytics.buckets.score'
};

export function dimensionLabel(row: AnalyticsRow, dimension: string, translate: Translate): string {
  const id = row[`${dimension}_id`];
  const label = textCell(row, `${dimension}_label`);
  const bucketPrefix = BUCKET_TRANSLATION_PREFIX[dimension];

  if (bucketPrefix) return translate(`${bucketPrefix}.${id}`);

  if (dimension === 'status') return translate(`analytics.status.${id}`);

  if (dimension === 'day' || dimension === 'period') {
    return typeof id === 'string'
      ? new Date(`${id}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
      : '';
  }

  if (id === null && dimension === 'section') return translate('analytics.not_in_section');

  if (id === null && dimension === 'cohort') return translate('analytics.legend.all_students');

  return label ?? String(id ?? '');
}

export function hasStudents(row: AnalyticsRow): boolean {
  return (numberCell(row, 'students__value') ?? 0) > 0;
}

/**
 * "Cohort 2 and Cohort 5", or "Cohort 2, Cohort 5, Cohort 6 and 2 more", for cohorts with no students yet.
 * Null when there are none. The empty-cohort widget names a capped page but reports the exact total, so the
 * count can describe every empty cohort while the sentence stays short.
 */
export function emptyCohortNames(
  result: AnalyticsResult | null,
  translate: Translate,
  options: { countFromTotal?: boolean } = {}
): { names: string; count: number } | null {
  const empty = (result?.rows ?? []).filter((row) => !hasStudents(row));
  if (empty.length === 0) return null;

  const shown = empty
    .slice(0, ANALYTICS_LIMITS.emptyCohortNames)
    .map((row) => dimensionLabel(row, 'cohort', translate));
  const total = options.countFromTotal ? Math.max(result?.total ?? 0, empty.length) : empty.length;
  const more = total - shown.length;
  const names =
    more > 0 ? translate('analytics.names_and_more', { names: shown.join(', '), count: more }) : shown.join(', ');

  return { names, count: total };
}

export function toChartPoints(result: AnalyticsResult, dimension: string, translate: Translate): AnalyticsChartPoint[] {
  const measureKeys = result.columns.filter((column) => column.role === 'measure').map((column) => column.key);

  return result.rows.map((row, index) => {
    const values = Object.fromEntries(measureKeys.map((key) => [key, numberCell(row, key)]));
    const label = dimensionLabel(row, dimension, translate);

    return {
      ...values,
      key: String(row[`${dimension}_id`] ?? `none-${index}`),
      label,
      rank: numberCell(row, `${dimension}_rank`) ?? index
    };
  });
}

function createChartPoint(
  row: AnalyticsRow,
  dimension: string,
  key: string,
  index: number,
  translate: Translate
): AnalyticsChartPoint {
  const label = dimensionLabel(row, dimension, translate);
  const rank = numberCell(row, `${dimension}_rank`) ?? index;

  return { key, label, rank };
}

export function toSeriesPoints(
  result: AnalyticsResult,
  xDimension: string,
  seriesDimension: string,
  measureKey: string,
  translate: Translate
): { points: AnalyticsChartPoint[]; seriesKeys: Array<{ key: string; label: string }> } {
  const pointsByKey = new Map<string, AnalyticsChartPoint>();
  const seriesByKey = new Map<string, string>();

  result.rows.forEach((row, index) => {
    const xKey = String(row[`${xDimension}_id`] ?? `none-${index}`);
    const seriesKey = String(row[`${seriesDimension}_id`] ?? NO_COHORT_SERIES_KEY);
    const point = pointsByKey.get(xKey) ?? createChartPoint(row, xDimension, xKey, index, translate);

    point[seriesKey] = numberCell(row, measureKey);
    pointsByKey.set(xKey, point);
    seriesByKey.set(seriesKey, dimensionLabel(row, seriesDimension, translate));
  });

  const points = [...pointsByKey.values()].sort((left, right) => left.rank - right.rank);
  const seriesKeys = [...seriesByKey.entries()].map(([key, label]) => ({ key, label }));

  return { points, seriesKeys };
}

export function toDonutSegments(result: AnalyticsResult, dimension: string, translate: Translate): DonutSegment[] {
  const measureKey = result.columns.find((column) => column.role === 'measure')?.key ?? '';
  const segments = result.rows.map((row, index) => {
    const id = row[`${dimension}_id`];
    const color = isAnalyticsStatus(id) ? STATUS_COLORS[id] : cycleColor(index);
    const label = dimensionLabel(row, dimension, translate);
    const value = numberCell(row, measureKey) ?? 0;

    return { key: String(id ?? index), label, value, color };
  });
  if (dimension !== 'status') return segments;

  const order = STATUS_DISPLAY_ORDER as readonly string[];

  return segments
    .filter((segment) => segment.value > 0)
    .sort((left, right) => order.indexOf(left.key) - order.indexOf(right.key));
}

export function histogramPoints(
  result: AnalyticsResult,
  dimension: string,
  translate: Translate
): AnalyticsChartPoint[] {
  const scored = result.rows.filter((row) => row[`${dimension}_id`] !== null);

  return toChartPoints({ ...result, rows: scored }, dimension, translate);
}

export function toHbarItems(result: AnalyticsResult, dimension: string | null, translate: Translate): HbarItem[] {
  const measures = result.columns.filter((column) => column.role === 'measure');
  const firstMeasure = measures[0];
  if (!firstMeasure) return [];

  const isPercent = firstMeasure.valueType === 'percent';
  const format = isPercent ? formatPercent : formatCount;

  if (!dimension) {
    const row = result.rows[0];

    return measures.map((measure) => {
      const value = numberCell(row, measure.key);
      const label = translate(`analytics.measures.${measure.key}`);

      return { key: measure.key, label, value, display: format(value), tone: 'danger' };
    });
  }

  return toChartPoints(result, dimension, translate).map((point) => {
    const raw = point[firstMeasure.key];
    const value = typeof raw === 'number' ? raw : null;

    return { key: point.key, label: point.label, value, display: format(value) };
  });
}

export const DRILLDOWN_PANEL_ID = 'analytics-drilldown-panel';

export function drilldownTabId(segmentKey: string): string {
  return `analytics-drilldown-tab-${segmentKey}`;
}

export const ATTENTION_REASONS: ReadonlyArray<{ key: string; tone: AnalyticsTone }> = [
  { key: 'is_inactive__count_if', tone: 'danger' },
  { key: 'is_low_score__count_if', tone: 'danger' },
  { key: 'is_overdue__count_if', tone: 'warning' },
  { key: 'is_low_video__count_if', tone: 'warning' }
];

const COMPLETE_PERCENT = 100;

/**
 * The segments a widget's drawer can switch between, built from the same result rows the chart draws so each
 * option's count matches the chart. Null for a widget whose Expand opens one whole list, or that has no segments.
 */
export function drilldownSegmentSet(
  widgetId: string,
  result: AnalyticsResult,
  translate: Translate
): DrilldownSegmentSet | null {
  if (!expandNeedsSegmentSwitcher(widgetId)) return null;

  if (widgetId === 'needs_attention') {
    const row = result.rows[0];
    const options = ATTENTION_REASONS.map(({ key }): DrilldownSegment => {
      const count = numberCell(row, key) ?? 0;

      return { key, label: translate(`analytics.measures.${key}`), count, isEmpty: count === 0 };
    });

    return { control: 'tabs', options };
  }

  if (widgetId === 'lesson_dropoff') {
    const options = toHbarItems(result, 'lesson', translate).map(
      (item): DrilldownSegment => ({
        key: item.key,
        label: item.label,
        count: null,
        isEmpty: (item.value ?? COMPLETE_PERCENT) >= COMPLETE_PERCENT
      })
    );

    return options.length > 0 ? { control: 'select', options } : null;
  }

  const options = toDonutSegments(result, 'status', translate).map(
    (segment): DrilldownSegment => ({
      key: segment.key,
      label: segment.label,
      count: segment.value,
      isEmpty: segment.value === 0
    })
  );

  return options.length > 0 ? { control: 'tabs', options } : null;
}

export function hbarMax(items: HbarItem[], isPercent: boolean): number {
  if (isPercent) return 100;

  return Math.max(1, ...items.map((item) => item.value ?? 0));
}

/**
 * The adjacent pair of lessons with the largest fall in completion, or null when completion never falls.
 */
export function steepestDrop(items: readonly HbarItem[]): { from: string; to: string } | null {
  let steepest: { from: string; to: string; fall: number } | null = null;

  for (let index = 1; index < items.length; index += 1) {
    const previous = items[index - 1];
    const current = items[index];
    if (previous.value === null || current.value === null) continue;

    const fall = previous.value - current.value;
    if (fall > 0 && (!steepest || fall > steepest.fall)) {
      steepest = { from: previous.label, to: current.label, fall };
    }
  }

  return steepest ? { from: steepest.from, to: steepest.to } : null;
}

/**
 * Every cohort in the course, newest first, with the student and completion counts used by the chart selector.
 */
export function cohortOptionsFromResult(result: AnalyticsResult | null, translate: Translate): AnalyticsCohortOption[] {
  if (!result) return [];

  const optionsById = new Map<string, AnalyticsCohortOption>();
  for (const row of result.rows) {
    const id = textCell(row, 'cohort_id');
    if (!id) continue;

    const students = numberCell(row, 'students__value') ?? 0;
    const completedStudents = numberCell(row, 'completed_students__value') ?? 0;
    const createdAt = textCell(row, 'cohort_created_at__value') ?? '';

    optionsById.set(id, {
      id,
      name: dimensionLabel(row, 'cohort', translate),
      students,
      completedStudents,
      createdAt
    });
  }

  return [...optionsById.values()].sort(
    (left, right) => right.createdAt.localeCompare(left.createdAt) || left.name.localeCompare(right.name)
  );
}

/**
 * Cohort options from the chart result itself, used only while the cohort summary is still loading.
 */
export function cohortOptionsFromSeries(
  seriesKeys: ReadonlyArray<{ key: string; label: string }>
): AnalyticsCohortOption[] {
  return seriesKeys
    .filter((entry) => entry.key !== NO_COHORT_SERIES_KEY)
    .map((entry) => ({
      id: entry.key,
      name: entry.label,
      students: null,
      completedStudents: null,
      createdAt: ''
    }));
}

/**
 * The starting selection: the newest cohorts that have students, so the chart opens on a readable comparison.
 */
export function defaultCohortIds(cohorts: readonly AnalyticsCohortOption[]): string[] {
  return cohorts
    .filter((cohort) => cohort.students === null || cohort.students > 0)
    .slice(0, ANALYTICS_LIMITS.chartedCohorts)
    .map((cohort) => cohort.id);
}

/**
 * The cohorts the user picked, newest first, dashed and marked "(in progress)" while some students haven't finished.
 * Direct students always stay on as their own line, so the chart never hides them when the selection changes.
 */
export function chartedCohorts(
  seriesKeys: ReadonlyArray<{ key: string; label: string }>,
  cohorts: readonly AnalyticsCohortOption[],
  selectedIds: readonly string[],
  translate: Translate
): Array<{ key: string; label: string; dashed: boolean }> {
  const cohortSeries = seriesKeys.filter((entry) => entry.key !== NO_COHORT_SERIES_KEY);
  const directSeries = seriesKeys.find((entry) => entry.key === NO_COHORT_SERIES_KEY);
  const directEntry = directSeries
    ? { ...directSeries, label: translate('analytics.legend.direct_students'), dashed: false }
    : null;

  if (cohortSeries.length === 0) {
    return seriesKeys.map((entry) =>
      entry.key === NO_COHORT_SERIES_KEY && directEntry ? directEntry : { ...entry, dashed: false }
    );
  }

  const seriesById = new Map(cohortSeries.map((entry) => [entry.key, entry]));
  const optionsById = new Map(cohorts.map((cohort) => [cohort.id, cohort]));
  const selected = new Set(selectedIds);
  const knownIds = cohorts.filter((cohort) => selected.has(cohort.id)).map((cohort) => cohort.id);
  const unknownIds = selectedIds.filter((id) => !optionsById.has(id) && seriesById.has(id));
  const orderedIds = [...new Set([...knownIds, ...unknownIds])];

  const charted = orderedIds.flatMap((id) => {
    const entry = seriesById.get(id);
    if (!entry) return [];

    const cohort = optionsById.get(id);
    if (cohort?.students === 0) return [];

    const isInProgress =
      cohort !== undefined &&
      cohort.students !== null &&
      cohort.completedStudents !== null &&
      cohort.completedStudents < cohort.students;
    const label = isInProgress ? translate('analytics.legend.in_progress', { name: entry.label }) : entry.label;

    return [{ key: entry.key, label, dashed: isInProgress }];
  });

  return directEntry ? [...charted, directEntry] : charted;
}

export function groupScoreDisplay(
  row: AnalyticsRow,
  scorePct: number | null,
  countKey: string,
  translate: Translate
): string {
  const count = numberCell(row, countKey) ?? 0;
  if (count === 0) return translate('analytics.no_students_yet');

  return scorePct === null ? translate('analytics.no_graded_attempts') : formatPercent(scorePct);
}

const POSITIVE_EMPTY_WIDGETS: ReadonlySet<string> = new Set(['needs_attention', 'overdue']);

const EMPTY_COPY_BY_WIDGET: Record<string, string> = {
  scores_by_exercise: 'scores',
  student_progression: 'student_scores',
  score_distribution: 'scores',
  score_distribution_course: 'scores',
  exercise_score_distribution: 'scores',
  hardest_exercises: 'hardest_exercises',
  scores_by_exercise_by_cohort: 'scores',
  section_scores: 'scores',
  hardest_questions: 'questions',
  logins_per_day: 'logins',
  logins_per_day_course: 'logins',
  lesson_dropoff: 'lessons',
  hiring_ramp: 'growth',
  courses_by_completion: 'courses_org',
  courses_at_a_glance: 'courses_cohort',
  courses_summary: 'courses_cohort',
  course_details: 'courses_cohort',
  student_courses: 'courses_cohort',
  cohorts_at_a_glance: 'cohorts_org',
  cohort_health: 'cohorts_org',
  avg_score_by_cohort: 'cohorts_org',
  avg_score_by_course: 'scores',
  cohorts_in_course: 'cohorts_course',
  cohort_details: 'cohorts_course',
  paths_at_a_glance: 'paths_org',
  path_status: 'paths_org',
  completion_by_path: 'paths_org'
};

function chartRows(widget: AnalyticsWidget, result: AnalyticsResult): AnalyticsRow[] {
  const dimension = widget.spec.dimensions?.[0];
  if (widget.viz !== 'histogram' || !dimension) return result.rows;

  return result.rows.filter((row) => row[`${dimension}_id`] !== null);
}

const NUMERIC_MEASURE_TYPES: ReadonlySet<AnalyticsColumn['valueType']> = new Set(['integer', 'number', 'percent']);

/**
 * True when a widget has nothing to show: no rows, or a chart whose every numeric measure is 0 or null.
 */
export function isEmptyResult(
  widget: AnalyticsWidget,
  result: AnalyticsResult,
  pageState?: AnalyticsPageState
): boolean {
  const rows = chartRows(widget, result);
  if (rows.length === 0) return true;

  if (widget.viz === 'kpi' || widget.viz === 'table' || widget.viz === 'matrix') return false;

  if (result.total > rows.length || (pageState && pageState.page > 1)) return false;

  const measureKeys = result.columns
    .filter((column) => column.role === 'measure' && NUMERIC_MEASURE_TYPES.has(column.valueType))
    .map((column) => column.key);

  return rows.every((row) => measureKeys.every((key) => row[key] === null || row[key] === 0));
}

function emptyAction(copyKey: string, context: AnalyticsWidgetContext): ScopeEmptyAction | null {
  if (copyKey === 'courses_cohort' && context.scopeType === 'cohort' && context.courseCount === 0) {
    return { href: `/cohorts/${context.scopeId}/courses`, labelKey: 'analytics.scope_empty.add_courses' };
  }

  if (copyKey === 'cohorts_org' && context.orgSlug) {
    return { href: `/org/${context.orgSlug}/cohorts`, labelKey: 'analytics.empty_states.create_cohort' };
  }

  if (copyKey === 'paths_org' && context.orgSlug) {
    return { href: `/org/${context.orgSlug}/paths`, labelKey: 'analytics.empty_states.open_paths' };
  }

  if (copyKey === 'cohorts_org_no_students' && context.orgSlug) {
    return { href: `/org/${context.orgSlug}/audience`, labelKey: 'analytics.scope_empty.add_students' };
  }

  if (copyKey === 'cohorts_course_no_students') {
    return { href: `/courses/${context.scopeId}/people`, labelKey: 'analytics.scope_empty.invite_students' };
  }

  return null;
}

/**
 * Why a widget is empty, in the user's terms: good news, nothing in the selected range, or activity still to come.
 */
export function widgetEmptyState(widget: AnalyticsWidget, context: AnalyticsWidgetContext): WidgetEmptyState {
  if (context.studentCount === 0) {
    return { kind: 'no_students', titleKey: 'analytics.no_students_yet', descriptionKey: null, vars: {}, action: null };
  }

  const rangeDays = ANALYTICS_RANGE_DAYS[context.range];
  if (POSITIVE_EMPTY_WIDGETS.has(widget.id)) {
    const titleKey = `analytics.empty_states.${widget.id}.title`;
    const descriptionKey = `analytics.empty_states.${widget.id}.description`;

    return { kind: 'positive', titleKey, descriptionKey, vars: {}, action: null };
  }

  if (widget.usesRange && rangeDays !== null) {
    const vars = { days: rangeDays };

    return {
      kind: 'range',
      titleKey: 'analytics.empty_states.range.title',
      descriptionKey: 'analytics.empty_states.range.description',
      vars,
      action: null
    };
  }

  let copyKey = EMPTY_COPY_BY_WIDGET[widget.id] ?? 'default';

  if (
    context.cohortCount > 0 &&
    context.scopeType === 'course' &&
    (widget.id === 'cohorts_in_course' || widget.id === 'cohort_details')
  ) {
    copyKey = 'cohorts_course_no_students';
  }

  if (
    context.cohortCount > 0 &&
    context.scopeType === 'org' &&
    (widget.id === 'cohort_health' || widget.id === 'avg_score_by_cohort')
  ) {
    copyKey = 'cohorts_org_no_students';
  }

  const action = emptyAction(copyKey, context);

  return {
    kind: 'waiting',
    titleKey: `analytics.empty_states.${copyKey}.title`,
    descriptionKey: `analytics.empty_states.${copyKey}.description`,
    vars: {},
    action
  };
}

const STATIC_NOTE_KEYS: Record<string, string> = {
  score_distribution: 'analytics.notes.score_distribution',
  score_distribution_course: 'analytics.notes.score_distribution',
  course_details: 'analytics.notes.course_details',
  section_scorecard: 'analytics.notes.section_scorecard',
  overdue: 'analytics.notes.overdue',
  hardest_questions: 'analytics.notes.hardest_questions_v2',
  logins_per_day_course: 'analytics.notes.logins_per_day'
};

const FIRST_TRY_KEYS = ['first_try_pass__pooled', 'passed_first_try__rate'];

function hasNoFirstTryData(result: AnalyticsResult | null): boolean {
  const firstTryKey = result?.columns.find((column) => FIRST_TRY_KEYS.includes(column.key))?.key;
  if (!result || !firstTryKey || result.rows.length === 0) return false;

  return result.rows.every((row) => row[firstTryKey] === null);
}

function studentsNoteKey(context: AnalyticsWidgetContext): string {
  if (context.scopeType === 'course') return 'analytics.notes.students.course_scope';

  return context.courseSelected ? 'analytics.notes.students.one_course' : 'analytics.notes.students.all_courses';
}

const TOP_LIST_WIDGETS: ReadonlySet<string> = new Set(['hardest_exercises', 'hardest_questions']);

/**
 * True when a widget that should show every row hit the server's safety cap. Paged widgets and top lists never are.
 */
function isCutShort(widget: AnalyticsWidget, result: AnalyticsResult): boolean {
  if (widget.pageGroup || TOP_LIST_WIDGETS.has(widget.id)) return false;

  return result.total > result.rows.length;
}

/**
 * The notes under a widget, in the prototype's customer wording. Empty when the prototype shows none.
 */
export function widgetNotes(
  widget: AnalyticsWidget,
  result: AnalyticsResult | null,
  context: AnalyticsWidgetContext,
  translate: Translate
): string[] {
  const notes: string[] = [];
  const staticKey = STATIC_NOTE_KEYS[widget.id];
  const shown = result?.rows.length ?? 0;

  if (staticKey) notes.push(translate(staticKey));

  if (widget.id === 'needs_attention' && context.scopeType !== 'org') {
    notes.push(translate('analytics.notes.needs_attention'));
  }

  if (widget.id === 'logins_per_day' && (context.scopeType === 'cohort' || context.scopeType === 'path')) {
    notes.push(translate('analytics.notes.logins_per_day'));
  }

  if (widget.id === 'students') notes.push(translate(studentsNoteKey(context)));

  if (widget.id === 'cohorts_at_a_glance' && shown > 0) notes.push(translate('analytics.notes.cohorts_select'));

  if (widget.id === 'courses_at_a_glance' && shown > 0) notes.push(translate('analytics.notes.courses_select'));

  if (widget.id === 'paths_at_a_glance' && shown > 0) notes.push(translate('analytics.notes.paths_select'));

  if (widget.id === 'path_status' || widget.id === 'completion_by_path') {
    notes.push(translate('analytics.notes.path_students'));
  }

  if (result && isCutShort(widget, result)) {
    notes.push(translate('analytics.notes.showing_first', { shown, total: result.total }));
  }

  if ((widget.id === 'cohort_health' || widget.id === 'avg_score_by_cohort') && shown > 0) {
    notes.push(translate('analytics.notes.cohorts_in_table', { count: shown }));
  }

  if (widget.id === 'avg_score_by_course' && shown > 0) {
    notes.push(translate('analytics.notes.courses_in_table', { count: shown }));
  }

  if (widget.id === 'cohort_health') {
    const empty = emptyCohortNames(result, translate);
    if (empty) notes.push(translate('analytics.notes.not_counted_empty', empty));
  }

  if (widget.id === 'cohorts_in_course' || widget.id === 'scores_by_exercise_by_cohort') {
    const empty = emptyCohortNames(context.emptyCohorts, translate, { countFromTotal: true });
    if (empty) notes.push(translate('analytics.notes.not_charted_empty', empty));
  }

  if (widget.id === 'scores_by_exercise_by_cohort' && result?.rows.some((row) => row['cohort_id'] === null)) {
    notes.push(translate('analytics.notes.direct_students_charted'));
  }

  if (widget.id === 'lesson_dropoff' && result) {
    const drop = steepestDrop(toHbarItems(result, 'lesson', translate));
    if (drop) notes.push(translate('analytics.notes.lesson_dropoff', drop));
  }

  if (hasNoFirstTryData(result)) notes.push(translate('analytics.notes.no_pass_mark'));

  return notes;
}

export const CHIP_CLASS = 'ui:border-border ui:bg-card rounded-full border px-3 py-1 text-xs tabular-nums';

export function truncateLabel(label: string, maxLength = 16): string {
  return label.length > maxLength ? `${label.slice(0, maxLength - 1)}…` : label;
}

function answerHint(context: string | null, wrongAnswer: string | null, translate: Translate): string | undefined {
  if (context && wrongAnswer) {
    return translate('analytics.question_hint.context_and_answer', { context, answer: wrongAnswer });
  }

  if (wrongAnswer) return translate('analytics.question_hint.answer', { answer: wrongAnswer });

  return context ?? undefined;
}

/** The line under a hardest question: its context, the most common wrong answer and, when known, the median time. */
export function questionHint(
  context: string | null,
  wrongAnswer: string | null,
  translate: Translate,
  medianTime?: string
): string | undefined {
  const hint = answerHint(context, wrongAnswer, translate);
  if (!medianTime) return hint;

  if (!hint) return translate('analytics.question_hint.median_time', { time: medianTime });

  return translate('analytics.question_hint.with_median_time', { hint, time: medianTime });
}

/** The median time label for a hardest question, shown only once enough students have a recorded time. */
export function hardestQuestionMedianTime(medianSeconds: number | null, timedCount: number | null): string | undefined {
  if ((timedCount ?? 0) < QUESTION_TIME_MIN_STUDENTS) return undefined;

  return questionTimeLabel(medianSeconds);
}

/** What stands in for the median time while too few students have a recorded time. Undefined when the count is unknown. */
export function hardestQuestionEmptyTime(
  questionHint: string | undefined,
  timedCount: number | null,
  translate: Translate
): HbarItem['emptyTime'] {
  if (timedCount === null || timedCount >= QUESTION_TIME_MIN_STUDENTS) return undefined;

  const label = questionHint
    ? translate('analytics.question_hint.with_empty_time_label', { hint: questionHint })
    : translate('analytics.question_hint.empty_time_label');
  const hint = translate('analytics.question_hint.empty_time_hint', {
    required: QUESTION_TIME_MIN_STUDENTS,
    timed: timedCount
  });

  return { label, hint };
}

export function formatShortDate(value: AnalyticsCell | undefined, locale?: string): string {
  if (typeof value !== 'string') return '–';

  const dateString = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value;
  const parsed = new Date(dateString);
  if (Number.isNaN(parsed.getTime())) return '–';

  return parsed.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
}

/**
 * "Section 2" (or "Section 2 · Title"), numbered by the section's position in the course outline.
 */
export function sectionLabel(
  sectionId: AnalyticsCell | undefined,
  structure: AnalyticsCourseStructure | undefined,
  translate: Translate,
  options: { withTitle: boolean }
): string {
  const section = structure?.sections.find((entry) => entry.id === sectionId);
  if (!section) return translate('analytics.not_in_section');

  const number = section.rank + 1;

  return options.withTitle
    ? translate('analytics.section_with_title', { number, title: section.title })
    : translate('analytics.section_number', { number });
}

export const STUDENT_FILTER_OPTIONS: { [Key in keyof StudentFilters]: ReadonlyArray<StudentFilters[Key]> } = {
  status: ['', 'at_risk', 'lagging', 'on_track', 'completed'],
  activity: ['', 'today', 'idle'],
  score: ['', 'lt50', 'mid', 'gte70'],
  flag: ['', 'overdue', 'certified', 'not_certified'],
  completion: ['', 'incomplete'],
  video: ['', 'low']
};

export const STUDENT_SORTS: readonly StudentSort[] = ['status', 'progress', 'name', 'low_score'];

const STUDENT_URL_PARAM_NAMES = { cohort: 'cohort', lesson: 'lesson', course: 'course' } as const;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function emptyStudentFilters(): StudentFilters {
  return { status: '', activity: '', score: '', flag: '', completion: '', video: '' };
}

export function emptyStudentRefFilters(): StudentRefFilters {
  return { cohortIds: [], lessonId: null };
}

export function isStudentFilterValue(key: keyof StudentFilters, value: string): boolean {
  return (STUDENT_FILTER_OPTIONS[key] as readonly string[]).includes(value);
}

export function isStudentSort(value: string): value is StudentSort {
  return (STUDENT_SORTS as readonly string[]).includes(value);
}

export function studentQueryParts(
  filters: StudentFilters,
  refs: StudentRefFilters = emptyStudentRefFilters()
): { filters: AnalyticsFilter[] } {
  const specFilters: AnalyticsFilter[] = [];

  if (filters.status) specFilters.push({ field: 'status', op: 'eq', value: filters.status });

  if (filters.activity === 'today') specFilters.push({ field: 'logged_in_today', op: 'is_true' });

  if (filters.activity === 'idle') specFilters.push({ field: 'is_inactive', op: 'is_true' });

  if (filters.score === 'lt50') specFilters.push({ field: 'avg_score_pct', op: 'lt', value: 50 });

  if (filters.score === 'mid') {
    specFilters.push({ field: 'avg_score_pct', op: 'gte', value: 50 }, { field: 'avg_score_pct', op: 'lt', value: 70 });
  }

  if (filters.score === 'gte70') specFilters.push({ field: 'avg_score_pct', op: 'gte', value: 70 });

  if (filters.flag === 'overdue') specFilters.push({ field: 'is_overdue', op: 'is_true' });

  if (filters.flag === 'certified') specFilters.push({ field: 'has_certificate', op: 'is_true' });

  if (filters.flag === 'not_certified') specFilters.push({ field: 'has_certificate', op: 'is_false' });

  if (filters.completion === 'incomplete') specFilters.push({ field: 'is_completed_all', op: 'is_false' });

  if (filters.video === 'low') specFilters.push({ field: 'is_low_video', op: 'is_true' });

  if (refs.cohortIds.length > 0) specFilters.push({ field: 'cohort', op: 'in', value: refs.cohortIds });

  if (refs.lessonId) specFilters.push({ field: 'lesson_incomplete', op: 'eq', value: refs.lessonId });

  return { filters: specFilters };
}

export function countActiveStudentFilters(
  filters: StudentFilters,
  refs: StudentRefFilters = emptyStudentRefFilters()
): number {
  const refCount = (refs.cohortIds.length > 0 ? 1 : 0) + (refs.lessonId ? 1 : 0);

  return Object.values(filters).filter(Boolean).length + refCount;
}

type ScoreBounds = { gte: number | null; lt: number | null };

function scoreFilterFromBounds(bounds: ScoreBounds): StudentFilters['score'] | null {
  if (bounds.gte === null && bounds.lt === 50) return 'lt50';

  if (bounds.gte === 50 && bounds.lt === 70) return 'mid';

  if (bounds.gte === 70 && bounds.lt === null) return 'gte70';

  return null;
}

function isStudentStatus(value: unknown): value is TAnalyticsStatus {
  return (
    typeof value === 'string' && (STUDENT_FILTER_OPTIONS.status as readonly string[]).includes(value) && value !== ''
  );
}

/**
 * The students table filters that reproduce a drill-down's spec filters, or null when the table cannot express
 * them exactly. A drill-down only offers its Students link when this returns a value, so the link never shows a
 * different list than the sheet.
 */
export function studentUrlFiltersFromSpec(specFilters: readonly AnalyticsFilter[]): StudentUrlFilters | null {
  const filters = emptyStudentFilters();
  const refs = emptyStudentRefFilters();
  const bounds: ScoreBounds = { gte: null, lt: null };
  let courseId: string | null = null;
  let hasScoreBounds = false;

  const setStatus = (status: TAnalyticsStatus) => {
    if (filters.status && filters.status !== status) return false;

    filters.status = status;

    return true;
  };

  for (const filter of specFilters) {
    const key = `${filter.field}:${filter.op}`;
    const value = filter.value;

    if (key === 'status:eq' && isStudentStatus(value)) {
      if (!setStatus(value)) return null;
    } else if (key === 'is_at_risk:is_true') {
      if (!setStatus('at_risk')) return null;
    } else if (key === 'is_completed_all:is_true') {
      if (!setStatus('completed')) return null;
    } else if (key === 'is_completed_all:is_false') {
      filters.completion = 'incomplete';
    } else if (key === 'logged_in_today:is_true') {
      if (filters.activity) return null;

      filters.activity = 'today';
    } else if (key === 'is_inactive:is_true') {
      if (filters.activity) return null;

      filters.activity = 'idle';
    } else if (key === 'is_overdue:is_true') {
      filters.flag = 'overdue';
    } else if (key === 'is_low_video:is_true') {
      filters.video = 'low';
    } else if (key === 'is_low_score:is_true') {
      if (bounds.lt !== null && bounds.lt !== 50) return null;

      hasScoreBounds = true;
      bounds.lt = 50;
    } else if (key === 'avg_score_pct:gte' && typeof value === 'number') {
      hasScoreBounds = true;
      bounds.gte = value;
    } else if (key === 'avg_score_pct:lt' && typeof value === 'number') {
      hasScoreBounds = true;
      bounds.lt = value;
    } else if (key === 'course:eq' && typeof value === 'string') {
      courseId = value;
    } else if (key === 'cohort:in' && Array.isArray(value)) {
      refs.cohortIds = [...value];
    } else if (key === 'cohort:eq' && typeof value === 'string') {
      refs.cohortIds = [value];
    } else if (key === 'lesson_incomplete:eq' && typeof value === 'string') {
      refs.lessonId = value;
    } else {
      return null;
    }
  }

  if (hasScoreBounds) {
    const score = scoreFilterFromBounds(bounds);
    if (!score) return null;

    filters.score = score;
  }

  if (filters.status === 'at_risk' || filters.status === 'lagging' || filters.status === 'on_track') {
    filters.completion = '';
  }

  return { filters, refs, courseId };
}

export function studentUrlSearchParams(target: StudentUrlFilters): URLSearchParams {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(target.filters)) {
    if (value) params.set(key, value);
  }

  if (target.refs.cohortIds.length > 0) params.set(STUDENT_URL_PARAM_NAMES.cohort, target.refs.cohortIds.join(','));

  if (target.refs.lessonId) params.set(STUDENT_URL_PARAM_NAMES.lesson, target.refs.lessonId);

  if (target.courseId) params.set(STUDENT_URL_PARAM_NAMES.course, target.courseId);

  return params;
}

function validUuid(value: string | null): string | null {
  return value && UUID_PATTERN.test(value) ? value : null;
}

/**
 * Reads the students table filters from a URL. Every value is checked against the allowed options or the uuid
 * shape, and anything else is dropped, so a hand-edited or stale link can only narrow the list it was meant to.
 */
export function parseStudentUrlFilters(params: URLSearchParams): StudentUrlFilters {
  const filters = emptyStudentFilters();
  const filterKeys = Object.keys(filters) as Array<keyof StudentFilters>;

  for (const key of filterKeys) {
    const value = params.get(key);
    if (value && isStudentFilterValue(key, value)) Object.assign(filters, { [key]: value });
  }

  const cohortIds = (params.get(STUDENT_URL_PARAM_NAMES.cohort) ?? '')
    .split(',')
    .flatMap((id) => validUuid(id.trim()) ?? [])
    .slice(0, ANALYTICS_LIMITS.maxFilterValues);
  const refs: StudentRefFilters = {
    cohortIds: [...new Set(cohortIds)],
    lessonId: validUuid(params.get(STUDENT_URL_PARAM_NAMES.lesson))
  };

  return { filters, refs, courseId: validUuid(params.get(STUDENT_URL_PARAM_NAMES.course)) };
}

export const STUDENTS_TABLE_ANCHOR = 'analytics-students';

const SCOPE_ANALYTICS_HREF: Record<Exclude<AnalyticsScopeRef['type'], 'org'>, (scopeId: string) => string> = {
  cohort: (scopeId) => `/cohorts/${scopeId}/analytics`,
  course: (scopeId) => `/courses/${scopeId}/analytics`,
  path: (scopeId) => `/paths/${scopeId}/analytics`
};

/**
 * Where "Open in Students tab" goes: the students table of the cohort or course page with the drill-down filters
 * in the query string. Null when the scope has no students table or the table cannot express the drill-down.
 */
export function studentsTabTarget(
  drilldown: AnalyticsDrilldown,
  scope: AnalyticsScopeRef
): (StudentUrlFilters & { href: string }) | null {
  if (scope.type === 'org' || drilldown.range !== 'all') return null;

  const target = studentUrlFiltersFromSpec(drilldown.filters);
  if (!target) return null;

  const courseId = scope.type === 'course' ? null : target.courseId;
  const params = studentUrlSearchParams({ ...target, courseId });
  const path = SCOPE_ANALYTICS_HREF[scope.type](scope.id);
  const query = params.size > 0 ? `?${params}` : '';

  return { ...target, courseId, href: `${path}${query}#${STUDENTS_TABLE_ANCHOR}` };
}

export function studentExportHeaders(translate: Translate): StudentExportHeaders {
  return {
    name: translate('analytics.columns.student'),
    email: translate('analytics.columns.email'),
    progress: translate('analytics.columns.progress'),
    nowAt: translate('analytics.columns.now_at'),
    finished: translate('analytics.finished'),
    averageScore: translate('analytics.columns.average_score'),
    coursesCompleted: translate('analytics.columns.courses_completed'),
    video: translate('analytics.columns.video'),
    classroom: translate('analytics.columns.classroom'),
    certificates: translate('analytics.columns.certificates'),
    lastLogin: translate('analytics.columns.last_login'),
    status: translate('analytics.columns.status'),
    statusLabels: {
      at_risk: translate('analytics.status.at_risk'),
      lagging: translate('analytics.status.lagging'),
      on_track: translate('analytics.status.on_track'),
      completed: translate('analytics.status.completed')
    }
  };
}

function drilldownFacetLabel(facet: AnalyticsDrilldownFacet, lessonTitle: string | null, translate: Translate): string {
  switch (facet.kind) {
    case 'status':
      return translate(`analytics.status.${facet.status}`);
    case 'attention':
      return translate(`analytics.measures.is_${facet.reason}__count_if`);
    case 'cohort_health':
      return translate(`analytics.drilldown.cohort_health.${facet.health ?? 'any'}`);
    case 'overdue':
      return translate('analytics.flags.overdue');
    case 'completed':
      return translate('analytics.status.completed');
    case 'lesson_incomplete':
      return translate('analytics.drilldown.lesson_incomplete', {
        lesson: lessonTitle ?? translate('analytics.drilldown.lesson_fallback')
      });
    case 'score_bucket':
      return translate('analytics.drilldown.score_bucket', {
        range: translate(`analytics.buckets.score.${facet.bucket}`)
      });
    case 'scored':
      return translate('analytics.drilldown.scored');
  }
}

export function drilldownCourseId(drilldown: AnalyticsDrilldown): string | null {
  const courseFilter = drilldown.filters.find((filter) => filter.field === 'course' && filter.op === 'eq');

  return typeof courseFilter?.value === 'string' ? courseFilter.value : null;
}

/**
 * The drill-down sheet title: the student count, the filter in words, and the course and scope it applies to,
 * e.g. "20 students · At risk · Cohort A".
 */
export function drilldownHeading(
  params: {
    drilldown: AnalyticsDrilldown;
    total: number;
    scopeName: string | null;
    courseTitle: string | null;
    lessonTitle: string | null;
  },
  translate: Translate
): string {
  const { drilldown, total, scopeName, courseTitle, lessonTitle } = params;
  const facetLabel = drilldown.facet ? drilldownFacetLabel(drilldown.facet, lessonTitle, translate) : null;

  return [translate('analytics.drilldown.count', { count: total }), facetLabel, courseTitle, scopeName]
    .filter(Boolean)
    .join(' · ');
}

function isExerciseState(value: AnalyticsCell | undefined): value is StudentExerciseCell['state'] {
  return value === 'not_taken' || value === 'awaiting_grade' || value === 'graded';
}

export function pivotStudentExercises(result: AnalyticsResult): Record<string, Record<string, StudentExerciseCell>> {
  const cells: Record<string, Record<string, StudentExerciseCell>> = {};

  for (const row of result.rows) {
    const studentId = textCell(row, 'student_id');
    const exerciseId = textCell(row, 'exercise_id');
    if (!studentId || !exerciseId) continue;

    const state = row['state__value'];
    const passed = row['passed__value'];

    cells[studentId] ??= {};
    cells[studentId][exerciseId] = {
      scorePct: numberCell(row, 'best_score_pct__value'),
      state: isExerciseState(state) ? state : 'not_taken',
      passed: typeof passed === 'boolean' ? passed : null
    };
  }

  return cells;
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);

  if (value === null || typeof value !== 'object') return value;

  const entries = Object.entries(value).sort(([left], [right]) => left.localeCompare(right));

  return Object.fromEntries(entries.map(([key, entry]) => [key, sortKeys(entry)]));
}

/**
 * One key per distinct request, whatever order the spec's keys were written in, so identical widgets share one request.
 */
export function specRequestKey(scope: AnalyticsScopeRef, spec: AnalyticsSpec, refresh: boolean): string {
  return JSON.stringify(sortKeys({ scope, spec, refresh }));
}

const DEFAULT_COURSE_SORT: AnalyticsSpec['sort'] = [{ field: 'course', dir: 'asc' }];

/**
 * One page of a student's courses for the student sheet, sorted on the server.
 */
export function studentCoursesSpec(studentId: string, pageState: AnalyticsPageState): AnalyticsSpec {
  const sort = pageState.sort ? [{ field: pageState.sort.key, dir: pageState.sort.dir }] : DEFAULT_COURSE_SORT;

  return {
    source: 'student_course',
    dimensions: ['course'],
    measures: [
      { metric: 'progress_pct', agg: 'value' },
      { metric: 'now_at_title', agg: 'value' },
      { metric: 'avg_score_pct', agg: 'value' },
      { metric: 'pass_mark_passed', agg: 'value' },
      { metric: 'pass_mark_exercises', agg: 'value' },
      { metric: 'still_to_pass', agg: 'value' }
    ],
    filters: [{ field: 'student', op: 'eq', value: studentId }],
    sort,
    limit: ANALYTICS_LIMITS.cardPageSize,
    page: pageState.page,
    range: 'all'
  };
}

export function studentScoresSpec(studentId: string, courseId: string, range: TAnalyticsRange): AnalyticsSpec {
  return {
    source: 'assessment_result',
    dimensions: ['exercise'],
    measures: [
      { metric: 'best_score_pct', agg: 'value' },
      { metric: 'state', agg: 'value' }
    ],
    filters: [
      { field: 'course', op: 'eq', value: courseId },
      { field: 'student', op: 'eq', value: studentId }
    ],
    sort: [{ field: 'exercise', dir: 'asc' }],
    limit: 200,
    page: 1,
    range
  };
}

export function selectedStudentCourseSpec(studentId: string, courseId: string): AnalyticsSpec {
  return {
    source: 'student_course',
    dimensions: ['course'],
    measures: [
      { metric: 'progress_pct', agg: 'value' },
      { metric: 'now_at_title', agg: 'value' }
    ],
    filters: [
      { field: 'course', op: 'eq', value: courseId },
      { field: 'student', op: 'eq', value: studentId }
    ],
    sort: [],
    limit: 1,
    page: 1,
    range: 'all'
  };
}

export function toSelectedStudent(row: AnalyticsRow | undefined): SelectedStudent | null {
  if (!row) return null;

  const id = textCell(row, 'student_id');
  if (!id) return null;

  const name = textCell(row, 'name__value') ?? textCell(row, 'student_label') ?? '';

  return { id, name, row };
}

type KpiFormatter = (
  row: AnalyticsRow | undefined,
  translate: Translate,
  context: AnalyticsKpiContext
) => AnalyticsKpiDisplay;

type DeltaWording = 'gained' | 'compared';

function shareTrend(part: number | null, whole: number | null): AnalyticsTrend {
  const share = percentOf(part, whole);

  return share !== null && share >= ANALYTICS_THRESHOLDS.alertSharePct ? 'down' : 'flat';
}

function deltaPeriodKey(wording: DeltaWording, rangeDays: number | null): string {
  if (rangeDays === null) return wording === 'gained' ? 'this_week' : 'vs_last_week';

  return wording === 'gained' ? 'in_days' : 'vs_days_ago';
}

/**
 * The context line for a percentage that moved over the period: "+4 pts vs last week" under All time,
 * "+6 pts in the last 30 days" under a range. Green up, red down.
 */
export function formatPointsDelta(
  current: number | null,
  previous: number | null,
  wording: DeltaWording,
  rangeDays: number | null,
  translate: Translate
): Pick<AnalyticsKpiDisplay, 'description' | 'trend'> {
  if (current === null || previous === null) return {};

  const period = deltaPeriodKey(wording, rangeDays);
  const days = rangeDays ?? ANALYTICS_DEFAULT_PERIOD_DAYS;
  const points = Math.round(current - previous);
  if (points > 0) {
    return { description: translate(`analytics.kpi.delta.${period}.up`, { count: points, days }), trend: 'up' };
  }

  if (points < 0) {
    return { description: translate(`analytics.kpi.delta.${period}.down`, { count: -points, days }), trend: 'down' };
  }

  return { description: translate(`analytics.kpi.delta.${period}.flat`, { days }), trend: 'flat' };
}

function addedInRange(
  count: number,
  rangeDays: number,
  translate: Translate
): Pick<AnalyticsKpiDisplay, 'description' | 'trend'> {
  const description = translate('analytics.kpi.added_in_days', { count, days: rangeDays });

  return { description, trend: count > 0 ? 'up' : 'flat' };
}

function loggedInTitle(rangeDays: number | null, translate: Translate): string | undefined {
  return rangeDays === null ? undefined : translate('analytics.kpi.logged_in_days', { days: rangeDays });
}

function averageScoreKpi(
  row: AnalyticsRow | undefined,
  translate: Translate,
  context: AnalyticsKpiContext
): AnalyticsKpiDisplay {
  const value = formatPercent(row?.['avg_score_pct__avg']);
  const description =
    context.rangeDays === null
      ? translate('analytics.kpi.avg_score_hint')
      : translate('analytics.kpi.avg_score_in_days', { days: context.rangeDays });

  return { value, description, trend: 'flat' };
}

function progressKpi(
  row: AnalyticsRow | undefined,
  translate: Translate,
  rangeDays: number | null
): AnalyticsKpiDisplay {
  const average = numberCell(row, 'overall_progress_pct__avg');
  const existingAverage = numberCell(row, 'overall_progress_pct_existing__avg');
  const averageAtStart = numberCell(row, 'overall_progress_pct_at_period_start__avg');
  const delta = formatPointsDelta(existingAverage, averageAtStart, 'gained', rangeDays, translate);

  return { value: formatPercent(average), ...delta };
}

/**
 * Swaps cohort wording for path wording on a path dashboard, which reuses the cohort widgets: `x_cohort` becomes
 * `x_path`, and a key without the suffix gets `_path` added.
 */
function audienceKey(cohortKey: string, scopeType: AnalyticsScopeType): string {
  if (scopeType !== 'path') return cohortKey;

  return cohortKey.replace(/_cohort$/, '') + '_path';
}

function completedDescription(
  percent: string,
  certified: number,
  completedInPeriod: number,
  translate: Translate,
  context: AnalyticsKpiContext
): string {
  if (context.rangeDays !== null) {
    return translate(audienceKey('analytics.kpi.completed_in_days', context.scopeType), {
      percent,
      count: completedInPeriod,
      days: context.rangeDays
    });
  }

  if (context.courseSelected)
    return translate(audienceKey('analytics.kpi.share_of_cohort', context.scopeType), { percent });

  return translate(audienceKey('analytics.kpi.completed_certified', context.scopeType), { percent, count: certified });
}

const KPI_FORMATTERS: Record<string, KpiFormatter> = {
  kpi_logged_in_today: (row, translate, context) => {
    const activeKey = context.rangeDays === null ? 'logged_in_today__count_if' : 'logged_in_period__count_if';
    const active = numberCell(row, activeKey);
    const total = numberCell(row, 'rows__count');
    const value = `${formatCount(active)} / ${formatCount(total)}`;
    const percent = formatPercent(percentOf(active, total));
    const description = translate(audienceKey('analytics.kpi.share_of_cohort', context.scopeType), { percent });
    const title = loggedInTitle(context.rangeDays, translate);

    return { title, value, description, trend: 'flat' };
  },
  kpi_avg_progress: (row, translate, context) => {
    if (context.rangeDays !== null) return progressKpi(row, translate, context.rangeDays);

    const value = formatPercent(row?.['overall_progress_pct__avg']);
    const description = translate(audienceKey('analytics.kpi.avg_progress_hint', context.scopeType));

    return { value, description, trend: 'flat' };
  },
  kpi_avg_score: averageScoreKpi,
  kpi_avg_grade: averageScoreKpi,
  kpi_overdue: (row, translate) => {
    const overdue = numberCell(row, 'is_overdue__count_if');
    const total = numberCell(row, 'rows__count');
    const description = translate('analytics.kpi.overdue_hint');

    return { value: formatCount(overdue), description, trend: shareTrend(overdue, total) };
  },
  kpi_completed: (row, translate, context) => {
    const completed = numberCell(row, 'is_completed_all__count_if');
    const total = numberCell(row, 'rows__count');
    const certified = numberCell(row, 'certificates__sum') ?? 0;
    const completedInPeriod = numberCell(row, 'completed_all_in_period__count_if') ?? 0;
    const percent = formatPercent(percentOf(completed, total));
    const description = completedDescription(percent, certified, completedInPeriod, translate, context);
    const trend = context.rangeDays !== null && completedInPeriod > 0 ? 'up' : 'flat';

    return { value: formatCount(completed), description, trend };
  },
  kpi_enrolled: (row, translate, context) => {
    const enrolled = numberCell(row, 'rows__count');
    const enrolledInPeriod = numberCell(row, 'enrolled_in_period__count_if') ?? 0;
    const description =
      context.rangeDays === null
        ? translate('analytics.kpi.enrolled_this_week', { count: enrolledInPeriod })
        : translate('analytics.kpi.enrolled_in_days', { count: enrolledInPeriod, days: context.rangeDays });

    return { value: formatCount(enrolled), description, trend: enrolledInPeriod > 0 ? 'up' : 'flat' };
  },
  kpi_completion_rate: (row, translate, context) => {
    const rate = numberCell(row, 'is_completed__rate');
    const rateAtStart = numberCell(row, 'completion_rate_at_period_start__pooled');
    const delta = formatPointsDelta(rate, rateAtStart, 'compared', context.rangeDays, translate);

    return { value: formatPercent(rate), ...delta };
  },
  kpi_first_try_pass: (row, translate, context) => {
    const took = numberCell(row, 'took_pass_mark__count_if') ?? 0;
    const stillToPass = numberCell(row, 'has_still_to_pass__count_if') ?? 0;
    const value = formatPercent(row?.['first_try_pass__pooled']);
    const description =
      context.rangeDays === null
        ? translate('analytics.kpi.first_try_context', { took, still: stillToPass })
        : translate('analytics.kpi.first_try_in_days', { took, still: stillToPass, days: context.rangeDays });

    return { value, description, trend: 'flat' };
  },
  kpi_median_days: (row, translate, context) => {
    const days = numberCell(row, 'days_to_finish__median');
    const description =
      context.rangeDays === null
        ? translate('analytics.kpi.median_days_hint')
        : translate('analytics.kpi.median_days_in_days', { days: context.rangeDays });

    return { value: formatCount(days), description, trend: 'flat' };
  },
  kpi_logged_in_week: (row, translate, context) => {
    const active = numberCell(row, 'logged_in_period__count_if');
    const total = numberCell(row, 'rows__count');
    const percent = formatPercent(percentOf(active, total));
    const description = translate('analytics.kpi.share_of_enrolled', { percent });
    const title = loggedInTitle(context.rangeDays, translate);

    return { title, value: formatCount(active), description, trend: 'flat' };
  },
  kpi_progress_trend: (row, translate, context) => progressKpi(row, translate, context.rangeDays),
  kpi_completions: (row, translate, context) => {
    const completed = numberCell(row, 'is_completed__count_if');
    const enrolled = numberCell(row, 'rows__count');
    const completedInPeriod = numberCell(row, 'completed_in_period__count_if') ?? 0;
    if (context.rangeDays !== null) {
      return { value: formatCount(completed), ...addedInRange(completedInPeriod, context.rangeDays, translate) };
    }

    const percent = formatPercent(percentOf(completed, enrolled));
    const description = translate('analytics.kpi.share_of_enrolled', { percent });

    return { value: formatCount(completed), description, trend: completedInPeriod > 0 ? 'up' : 'flat' };
  },
  kpi_certificates: (row, translate, context) => {
    const certified = numberCell(row, 'is_certified__count_if');
    const completed = numberCell(row, 'is_completed__count_if');
    const certifiedInPeriod = numberCell(row, 'certified_in_period__count_if') ?? 0;
    if (context.rangeDays !== null) {
      return { value: formatCount(certified), ...addedInRange(certifiedInPeriod, context.rangeDays, translate) };
    }

    const percent = formatPercent(percentOf(certified, completed));
    const description = translate('analytics.kpi.share_of_completions', { percent });

    return { value: formatCount(certified), description, trend: 'flat' };
  },
  kpi_needs_attention: (row, translate) => {
    const flagged = numberCell(row, 'is_at_risk__count_if');
    const total = numberCell(row, 'rows__count');
    const description = translate('analytics.kpi.needs_attention_hint');

    return { value: formatCount(flagged), description, trend: shareTrend(flagged, total) };
  }
};

const NO_DATA_HINT_KEYS: Record<string, string> = {
  kpi_avg_score: 'analytics.kpi.no_data.graded',
  kpi_avg_grade: 'analytics.kpi.no_data.graded',
  kpi_first_try_pass: 'analytics.kpi.no_data.first_try',
  kpi_median_days: 'analytics.kpi.no_data.completions',
  kpi_completion_rate: 'analytics.kpi.no_data.enrolments'
};

function formatKpiValue(
  widget: AnalyticsWidget,
  result: AnalyticsResult | null,
  translate: Translate,
  context: AnalyticsKpiContext
): AnalyticsKpiDisplay {
  const formatter = KPI_FORMATTERS[widget.id];
  const row = result?.rows[0];
  if (formatter) return formatter(row, translate, context);

  const firstMeasure = widget.spec.measures[0];
  const value = formatCount(row?.[`${firstMeasure?.metric}__${firstMeasure?.agg}`]);

  return { value };
}

export function formatKpi(
  widget: AnalyticsWidget,
  result: AnalyticsResult | null,
  translate: Translate,
  context: AnalyticsKpiContext
): AnalyticsKpiDisplay {
  const display = formatKpiValue(widget, result, translate, context);
  if (!context.hasStudents && result) {
    return { ...display, description: translate('analytics.kpi.no_data.students'), trend: 'flat' };
  }

  const hintKey = NO_DATA_HINT_KEYS[widget.id];
  if (display.value !== '–' || !hintKey || !result) return display;

  const description =
    context.rangeDays === null
      ? translate(hintKey)
      : translate('analytics.kpi.no_data.in_days', { days: context.rangeDays });

  return { ...display, description, trend: 'flat' };
}

/**
 * The seats chip: used and not-joined seats from the org scope summary, which share one read, and the plan's limit.
 * Falls back to the plan usage count before the summary loads. Null without a seat limit.
 */
export function seatUsage(
  summary: Pick<AnalyticsScopeSummary, 'seatsUsed' | 'seatsNotJoined'> | null | undefined,
  planUsage: PlanSeatUsage | null | undefined
): SeatUsage | null {
  const limit = planUsage?.limit ?? null;
  if (limit === null) return null;

  const used = summary?.seatsUsed ?? planUsage?.used ?? 0;
  const notJoined = summary?.seatsNotJoined ?? 0;

  return { used, limit, notJoined };
}

export function growthYMax(
  points: readonly AnalyticsChartPoint[],
  valueKey: string,
  studentTarget: number | null,
  seatLimit: number | null
): number {
  const values = points.map((point) => point[valueKey]).filter((value): value is number => typeof value === 'number');

  return Math.max(1, ...values, studentTarget ?? 0, seatLimit ?? 0);
}

export function nextSort(current: TableSort | null, key: string): TableSort {
  if (current?.key === key) return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' };

  return { key, dir: 'asc' };
}

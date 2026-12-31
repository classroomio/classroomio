import { sql, type SQL } from 'drizzle-orm';

import { ROLE } from '@cio/utils/constants';
import { ANALYTICS_DEFAULT_PERIOD_DAYS } from '@cio/utils/constants/analytics';

import { pathCourseSql, pathMemberCtes } from './path-scope';
import { periodStartSql } from './period';
import type { AnalyticsCompileContext, AnalyticsOrderedItem, AnalyticsScopeRef } from './types';

/**
 * Comma-separated uuid parameters for an `IN (...)` list. Callers must pass a non-empty array.
 */
export function uuidList(values: readonly string[]): SQL {
  return sql.join(
    values.map((value) => sql`${value}::uuid`),
    sql`, `
  );
}

/**
 * Restricts `scope_course` to the courses a cohort or course scope covers, or the published courses of a learning
 * path (`path_course`); org scope adds nothing.
 */
function scopeTypeCourseFilter(scope: AnalyticsScopeRef): SQL {
  if (scope.type === 'cohort') {
    return sql`AND co.id IN (
      SELECT cc.course_id
      FROM cohort_course cc
      JOIN cohort ch ON ch.id = cc.cohort_id
      WHERE cc.cohort_id = ${scope.id} AND ch.organization_id = ${scope.orgId}
    )`;
  }

  if (scope.type === 'course') return sql`AND co.id = ${scope.id}`;

  if (scope.type === 'path') return sql`AND co.id IN (SELECT course_id FROM path_course)`;

  return sql``;
}

/** True for profiles with no non-active membership in the org, given as an id or as SQL that yields it. */
export function inactiveOrgMemberFilter(profileColumn: SQL, orgId: string | SQL): SQL {
  return sql`NOT EXISTS (
    SELECT 1
    FROM organizationmember om
    WHERE om.organization_id = ${orgId}
      AND om.profile_id = ${profileColumn}
      AND om.status <> 'ACTIVE'
  )`;
}

/**
 * Active, non-template courses of the scope's org, narrowed by the scope and any course pushdown.
 */
function scopeCourseSql(context: AnalyticsCompileContext): SQL {
  const { scope, pushdown } = context;
  const pushdownFilter = pushdown.courseIds?.length ? sql`AND co.id IN (${uuidList(pushdown.courseIds)})` : sql``;

  return sql`
    SELECT
      co.id AS course_id,
      co.group_id,
      co.title AS course_title,
      co.created_at AS course_created_at,
      COALESCE((co.metadata ->> 'isContentGroupingEnabled')::boolean, true) AS is_grouped
    FROM course co
    JOIN "group" g ON g.id = co.group_id
    WHERE g.organization_id = ${scope.orgId}
      AND co.status = 'ACTIVE'
      AND co.is_template = false
      ${scopeTypeCourseFilter(scope)}
      ${pushdownFilter}`;
}

/** Students enrolled in the cohort scope, excluding inactive org members. */
function cohortScopeStudentSql(context: AnalyticsCompileContext): SQL {
  const { scope, pushdown } = context;
  const studentFilter = pushdown.studentIds?.length
    ? sql`AND cm.profile_id IN (${uuidList(pushdown.studentIds)})`
    : sql``;
  const cohortFilter = pushdown.cohortIds?.length
    ? sql`AND ${scope.id}::uuid IN (${uuidList(pushdown.cohortIds)})`
    : sql``;

  return sql`
    SELECT DISTINCT cm.profile_id, ${scope.id}::uuid AS cohort_id
    FROM cohort_member cm
    JOIN cohort ch ON ch.id = cm.cohort_id AND ch.organization_id = ${scope.orgId}
    WHERE cm.cohort_id = ${scope.id}
      AND cm.role_id = ${ROLE.STUDENT}
      AND cm.profile_id IS NOT NULL
      AND ${inactiveOrgMemberFilter(sql`cm.profile_id`, scope.orgId)}
      ${studentFilter}
      ${cohortFilter}`;
}

/** Student members of the learning path scope, excluding inactive org members. */
function pathScopeStudentSql(context: AnalyticsCompileContext): SQL {
  const { scope, pushdown } = context;
  const studentFilter = pushdown.studentIds?.length
    ? sql`AND lpm.profile_id IN (${uuidList(pushdown.studentIds)})`
    : sql``;

  return sql`
    SELECT DISTINCT lpm.profile_id, NULL::uuid AS cohort_id
    FROM learning_path_member lpm
    JOIN learning_path lp ON lp.id = lpm.learning_path_id AND lp.organization_id = ${scope.orgId}
    WHERE lpm.learning_path_id = ${scope.id}
      AND lpm.role_id = ${ROLE.STUDENT}
      AND lpm.removed_at IS NULL
      AND ${inactiveOrgMemberFilter(sql`lpm.profile_id`, scope.orgId)}
      ${studentFilter}`;
}

/** Enrollments of a cohort or learning path scope, each paired with its cohort id. */
function cohortScopeEnrollmentSql(): SQL {
  return sql`
    SELECT
      gm.id AS group_member_id,
      gm.profile_id,
      sc.course_id,
      sc.course_title,
      sc.course_created_at,
      gm.created_at AS enrolled_at,
      gm.completed_at,
      gm.certificate_earned_at,
      sl.cohort_id
    FROM scope_course sc
    JOIN groupmember gm ON gm.group_id = sc.group_id AND gm.role_id = ${ROLE.STUDENT}
    JOIN scope_student sl ON sl.profile_id = gm.profile_id`;
}

/**
 * Joins an enrollment to the cohorts containing its course. Empty unless the query groups by cohort.
 */
function cohortBridgeJoin(context: AnalyticsCompileContext): SQL {
  if (!context.byCohort) return sql``;

  return sql`
    LEFT JOIN LATERAL (
      SELECT cm.cohort_id
      FROM cohort_member cm
      JOIN cohort ch ON ch.id = cm.cohort_id AND ch.organization_id = ${context.scope.orgId} AND ch.status <> 'ARCHIVED'
      JOIN cohort_course cc ON cc.cohort_id = cm.cohort_id AND cc.course_id = sc.course_id
      WHERE cm.profile_id = gm.profile_id AND cm.role_id = ${ROLE.STUDENT}
    ) bridge ON true`;
}

/**
 * Enrollments for course and org scopes, carrying each learner's cohort when the query groups by one.
 */
function wideScopeEnrollmentSql(context: AnalyticsCompileContext): SQL {
  const { scope, pushdown, byCohort } = context;
  const cohortColumn = byCohort ? sql`bridge.cohort_id` : sql`NULL::uuid`;
  const studentFilter = pushdown.studentIds?.length
    ? sql`AND gm.profile_id IN (${uuidList(pushdown.studentIds)})`
    : sql``;
  const cohortFilter = !pushdown.cohortIds?.length
    ? sql``
    : byCohort
      ? sql`AND bridge.cohort_id IN (${uuidList(pushdown.cohortIds)})`
      : sql`AND EXISTS (
          SELECT 1
          FROM cohort_member cm
          JOIN cohort ch ON ch.id = cm.cohort_id AND ch.organization_id = ${scope.orgId} AND ch.status <> 'ARCHIVED'
          JOIN cohort_course cc ON cc.cohort_id = cm.cohort_id AND cc.course_id = sc.course_id
          WHERE cm.profile_id = gm.profile_id AND cm.role_id = ${ROLE.STUDENT}
            AND cm.cohort_id IN (${uuidList(pushdown.cohortIds)})
        )`;

  return sql`
    SELECT
      gm.id AS group_member_id,
      gm.profile_id,
      sc.course_id,
      sc.course_title,
      sc.course_created_at,
      gm.created_at AS enrolled_at,
      gm.completed_at,
      gm.certificate_earned_at,
      ${cohortColumn} AS cohort_id
    FROM scope_course sc
    JOIN groupmember gm ON gm.group_id = sc.group_id AND gm.role_id = ${ROLE.STUDENT} AND gm.profile_id IS NOT NULL
    ${cohortBridgeJoin(context)}
    WHERE ${inactiveOrgMemberFilter(sql`gm.profile_id`, scope.orgId)}
      ${studentFilter}
      ${cohortFilter}`;
}

/**
 * The course outline as a VALUES table. An empty list keeps the columns and returns no rows.
 */
function orderedItemsSql(items: readonly AnalyticsOrderedItem[]): SQL {
  if (items.length === 0) {
    return sql`
      SELECT NULL::uuid AS course_id, NULL::uuid AS item_id, NULL::text AS item_type,
             NULL::int AS item_rank, NULL::uuid AS section_id, NULL::int AS section_rank
      WHERE false`;
  }

  const rows = items.map(
    (item) =>
      sql`(${item.courseId}::uuid, ${item.itemId}::uuid, ${item.itemType}::text, ${item.itemRank}::int, ${item.sectionId}::uuid, ${item.sectionRank}::int)`
  );

  return sql`
    SELECT * FROM (VALUES ${sql.join(rows, sql`, `)})
      AS ordered(course_id, item_id, item_type, item_rank, section_id, section_rank)`;
}

/**
 * The CTEs that scope courses, students and enrollments to the input scope and outline. Spec filters only narrow
 * them, and they must precede `analyticsMetricCtes` in the same WITH clause. A learning path scope also defines
 * `path_course`, `path_member` and `path_member_course` (see `path-scope.ts`).
 */
export function scopeCtes(context: AnalyticsCompileContext): SQL {
  const courseItem = orderedItemsSql(context.orderedItems);

  if (context.scope.type === 'path') {
    const periodStart = periodStartSql(context);

    return sql`
      path_course AS (${pathCourseSql(context.scope)}),
      scope_course AS (${scopeCourseSql(context)}),
      scope_student AS (${pathScopeStudentSql(context)}),
      scope_enrollment AS (${cohortScopeEnrollmentSql()}),
      scope_member AS (
        SELECT DISTINCT group_member_id, profile_id, course_id, course_title, course_created_at, enrolled_at, completed_at, certificate_earned_at
        FROM scope_enrollment
      ),
      course_item AS (${courseItem}),
      ${pathMemberCtes(context.scope, periodStart)}`;
  }

  if (context.scope.type === 'cohort') {
    return sql`
      scope_course AS (${scopeCourseSql(context)}),
      scope_student AS (${cohortScopeStudentSql(context)}),
      scope_enrollment AS (${cohortScopeEnrollmentSql()}),
      scope_member AS (
        SELECT DISTINCT group_member_id, profile_id, course_id, course_title, course_created_at, enrolled_at, completed_at, certificate_earned_at
        FROM scope_enrollment
      ),
      course_item AS (${courseItem})`;
  }

  return sql`
    scope_course AS (${scopeCourseSql(context)}),
    scope_enrollment AS (${wideScopeEnrollmentSql(context)}),
    scope_student AS (SELECT DISTINCT profile_id, cohort_id FROM scope_enrollment),
    scope_member AS (
      SELECT DISTINCT group_member_id, profile_id, course_id, course_title, course_created_at, enrolled_at, completed_at, certificate_earned_at
      FROM scope_enrollment
    ),
    course_item AS (${courseItem})`;
}

/**
 * A compile context with no filters, for summary and course-list queries.
 */
export function plainScopeContext(scope: AnalyticsScopeRef): AnalyticsCompileContext {
  return {
    scope,
    orderedItems: [],
    pushdown: {},
    byCohort: false,
    loginWindowDays: 14,
    rangeDays: null,
    periodDays: ANALYTICS_DEFAULT_PERIOD_DAYS
  };
}

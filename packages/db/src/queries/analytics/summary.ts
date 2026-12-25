import { sql, type SQL } from 'drizzle-orm';

import { ROLE } from '@cio/utils/constants';
import { db, type DbOrTxClient } from '@db/drizzle';

import { countActiveStudents, countNotJoinedSeatHolders } from '../organization/organization';
import { inactiveOrgMemberFilter, plainScopeContext, scopeCtes } from './scope';
import type { AnalyticsScopeCourse, AnalyticsScopeRef, AnalyticsScopeSummary } from './types';

function scopeNameSql(scope: AnalyticsScopeRef): SQL {
  if (scope.type === 'cohort') return sql`(SELECT name FROM cohort WHERE id = ${scope.id})`;

  if (scope.type === 'course') return sql`(SELECT title FROM course WHERE id = ${scope.id})`;

  if (scope.type === 'path') return sql`(SELECT name FROM learning_path WHERE id = ${scope.id})`;

  return sql`(SELECT name FROM organization WHERE id = ${scope.orgId})`;
}

/**
 * Students in the scope. An organization's learners are its student members, enrolled or not: enrollment-only counting
 * reported zero for an academy whose learners had not joined a course yet.
 */
function scopeStudentCountSql(scope: AnalyticsScopeRef): SQL {
  if (scope.type !== 'org') return sql`(SELECT COUNT(DISTINCT profile_id) FROM scope_student)::int`;

  return sql`(
    SELECT COUNT(DISTINCT om.profile_id)
    FROM organizationmember om
    WHERE om.organization_id = ${scope.orgId}
      AND om.role_id = ${ROLE.STUDENT}
      AND om.profile_id IS NOT NULL
      AND ${inactiveOrgMemberFilter(sql`om.profile_id`, scope.orgId)}
  )::int`;
}

/** Invited students who have not accepted yet; zero outside cohort scope. */
function pendingCountSql(scope: AnalyticsScopeRef): SQL {
  if (scope.type !== 'cohort') return sql`0`;

  return sql`(
    SELECT COUNT(*) FROM cohort_member
    WHERE cohort_id = ${scope.id} AND role_id = ${ROLE.STUDENT} AND profile_id IS NULL
  )`;
}

/**
 * Seat usage with the same rules as the plan's student limit, and how many of those seats belong to students who have
 * not joined yet. Null outside org scope.
 */
async function orgSeatCounts(
  scope: AnalyticsScopeRef,
  dbClient: DbOrTxClient
): Promise<{ used: number | null; notJoined: number | null }> {
  if (scope.type !== 'org') return { used: null, notJoined: null };

  const [used, notJoined] = await Promise.all([
    countActiveStudents(scope.orgId, dbClient),
    countNotJoinedSeatHolders(scope.orgId, dbClient)
  ]);

  return { used, notJoined };
}

/** The cohort description with blanks as null; null outside cohort scope. */
function scopeDescriptionSql(scope: AnalyticsScopeRef): SQL {
  if (scope.type === 'cohort') return sql`(SELECT NULLIF(description, '') FROM cohort WHERE id = ${scope.id})`;

  return sql`NULL::text`;
}

/**
 * Non-archived cohorts holding the course, or every non-archived org cohort; zero for a cohort scope.
 */
function cohortCountSql(scope: AnalyticsScopeRef): SQL {
  if (scope.type === 'course') {
    return sql`(
      SELECT COUNT(DISTINCT cohort.id) FROM cohort
      JOIN cohort_course cc ON cc.cohort_id = cohort.id AND cc.course_id = ${scope.id}
      WHERE cohort.organization_id = ${scope.orgId} AND cohort.status <> 'ARCHIVED'
    )`;
  }

  if (scope.type === 'org') {
    return sql`(SELECT COUNT(*) FROM cohort WHERE organization_id = ${scope.orgId} AND status <> 'ARCHIVED')`;
  }

  return sql`0`;
}

/** Active cohorts of the org; zero outside org scope. */
function activeCohortCountSql(scope: AnalyticsScopeRef): SQL {
  if (scope.type !== 'org') return sql`0`;

  return sql`(SELECT COUNT(*) FROM cohort WHERE organization_id = ${scope.orgId} AND status = 'ACTIVE')`;
}

/** Active learning paths of the org; zero outside org scope. */
function pathCountSql(scope: AnalyticsScopeRef): SQL {
  if (scope.type !== 'org') return sql`0`;

  return sql`(SELECT COUNT(*) FROM learning_path WHERE organization_id = ${scope.orgId} AND status = 'ACTIVE')`;
}

/** The org's stored student target; null outside org scope. */
function studentTargetSql(scope: AnalyticsScopeRef): SQL {
  if (scope.type !== 'org') return sql`NULL::int`;

  return sql`(SELECT (settings -> 'analytics' ->> 'studentTarget')::int FROM organization WHERE id = ${scope.orgId})`;
}

/**
 * The in-scope courses as a JSON array for the course picker: in path order for a learning path, by title
 * otherwise.
 */
function scopeCoursesSql(scope: AnalyticsScopeRef): SQL {
  const course = sql`json_build_object(
    'id', sc.course_id,
    'title', sc.course_title,
    'isGrouped', sc.is_grouped,
    'hasPassRequired', EXISTS (
      SELECT 1 FROM exercise
      LEFT JOIN course_section ON course_section.id = exercise.section_id
      WHERE COALESCE(exercise.course_id, course_section.course_id) = sc.course_id
        AND exercise.completion_policy = 'passed'
    )
  )`;

  if (scope.type === 'path') {
    return sql`
      SELECT json_agg(${course} ORDER BY pc.path_order, pc.path_added_at, sc.course_id)
      FROM scope_course sc
      JOIN path_course pc ON pc.course_id = sc.course_id`;
  }

  return sql`SELECT json_agg(${course} ORDER BY sc.course_title) FROM scope_course sc`;
}

/**
 * Name, description, counts, student target and in-scope courses for a dashboard header. The caller must authorize
 * the scope first.
 */
export async function getAnalyticsScopeSummary(
  scope: AnalyticsScopeRef,
  dbClient: DbOrTxClient = db
): Promise<AnalyticsScopeSummary> {
  try {
    const result = await dbClient.execute(sql`
      WITH ${scopeCtes(plainScopeContext(scope))}
      SELECT
        COALESCE(${scopeNameSql(scope)}, '') AS name,
        ${scopeDescriptionSql(scope)} AS description,
        ${scopeStudentCountSql(scope)} AS student_count,
        ${pendingCountSql(scope)}::int AS pending_count,
        ${cohortCountSql(scope)}::int AS cohort_count,
        ${activeCohortCountSql(scope)}::int AS active_cohort_count,
        ${pathCountSql(scope)}::int AS path_count,
        ${studentTargetSql(scope)} AS student_target,
        COALESCE((${scopeCoursesSql(scope)}), '[]'::json) AS courses`);
    const seats = await orgSeatCounts(scope, dbClient);
    const [row] = Array.from(result) as Array<{
      name: string;
      description: string | null;
      student_count: number;
      pending_count: number;
      cohort_count: number;
      active_cohort_count: number;
      path_count: number;
      student_target: number | null;
      courses: AnalyticsScopeCourse[];
    }>;

    return {
      name: row?.name ?? '',
      description: row?.description ?? null,
      studentCount: row?.student_count ?? 0,
      pendingCount: row?.pending_count ?? 0,
      cohortCount: row?.cohort_count ?? 0,
      activeCohortCount: row?.active_cohort_count ?? 0,
      pathCount: row?.path_count ?? 0,
      studentTarget: row?.student_target ?? null,
      seatsUsed: seats.used,
      seatsNotJoined: seats.notJoined,
      courses: row?.courses ?? []
    };
  } catch (error) {
    console.error('getAnalyticsScopeSummary error:', error);
    throw new Error(`Failed to load analytics scope: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Ids of the active, non-template courses an authorized scope covers; for a learning path, its published courses.
 */
export async function listAnalyticsScopeCourseIds(
  scope: AnalyticsScopeRef,
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  try {
    const result = await dbClient.execute(sql`
      WITH ${scopeCtes(plainScopeContext(scope))}
      SELECT course_id FROM scope_course`);

    return (Array.from(result) as Array<{ course_id: string }>).map((row) => row.course_id);
  } catch (error) {
    console.error('listAnalyticsScopeCourseIds error:', error);
    throw new Error(
      `Failed to list analytics scope courses: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

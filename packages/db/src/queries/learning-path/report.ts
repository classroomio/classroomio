import { sql, type SQL } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';
import { ROLE } from '@cio/utils/constants';
import type { TLearningPathRequirementKind } from '@cio/utils/functions/learning-path-course-rules';

import * as schema from '../../schema';
import { submissionScoreReachesSql } from '../course/progression';
import { inactiveOrgMemberFilter } from '../analytics/scope';
import { pathCourseIsActiveSql, pathCoursePositionSql } from './learning-path-course';

const SLOT_ALIASES = { link: sql`lpc`, course: sql`c` };

/**
 * Whether a member is blocked on the slot's required exercise: graded, failed at the path's pass
 * mark, and the exercise allows no further attempt. Needs `lpc`, `c` and `lpm` in scope.
 */
function blockedOnRequiredExerciseSql(): SQL<boolean> {
  const threshold = sql`COALESCE((lpc.requirement->>'passThreshold')::int, ex.pass_threshold, 100)`;

  return sql<boolean>`(
    lpc.requirement->>'kind' IN ('exercise', 'progress_and_exercise')
    AND EXISTS (
      SELECT 1
      FROM ${schema.exercise} ex
      JOIN ${schema.groupmember} gm ON gm.group_id = c.group_id AND gm.profile_id = lpm.profile_id
      WHERE ex.id::text = lpc.requirement->>'exerciseId'
        AND ex.course_id = c.id
        AND NOT ex.allow_multiple_attempts
        AND EXISTS (
          SELECT 1 FROM ${schema.submission} cs
          WHERE cs.exercise_id = ex.id AND cs.submitted_by = gm.id AND cs.grading_state = 'completed'
        )
        AND NOT EXISTS (
          SELECT 1 FROM ${schema.submission} cs
          WHERE cs.exercise_id = ex.id AND cs.submitted_by = gm.id AND cs.grading_state <> 'completed'
        )
        AND NOT EXISTS (
          SELECT 1 FROM ${schema.submission} cs
          WHERE cs.exercise_id = ex.id AND cs.submitted_by = gm.id
            AND ${submissionScoreReachesSql('ex', 'cs', threshold)}
        )
    )
  )`;
}

export interface TPathCourseRequirementStat {
  learningPathCourseId: string;
  requirementKind: TLearningPathRequirementKind;
  overdueCount: number;
  /** Students who failed the required exercise and have no attempt left. */
  blockedCount: number;
}

/** Per visible course: how many student members are overdue on it or blocked on its requirement. */
export async function getPathCourseRequirementStats(
  learningPathId: string,
  dbClient: DbOrTxClient = db
): Promise<TPathCourseRequirementStat[]> {
  try {
    const rows = await dbClient.execute<{
      learning_path_course_id: string;
      requirement_kind: TLearningPathRequirementKind;
      overdue_count: number;
      blocked_count: number;
    }>(sql`
      SELECT lpc.id AS learning_path_course_id,
        lpc.requirement->>'kind' AS requirement_kind,
        COUNT(lpm.id) FILTER (
          WHERE lpmc.completed_at IS NULL AND lpmc.due_at IS NOT NULL AND lpmc.due_at < now()
        )::int AS overdue_count,
        COUNT(lpm.id) FILTER (WHERE lpmc.completed_at IS NULL AND ${blockedOnRequiredExerciseSql()})::int AS blocked_count
      FROM ${schema.learningPathCourse} lpc
      JOIN ${schema.course} c ON c.id = lpc.course_id
      LEFT JOIN ${schema.learningPathMemberCourse} lpmc ON lpmc.learning_path_course_id = lpc.id
      LEFT JOIN ${schema.learningPathMember} lpm ON lpm.id = lpmc.learning_path_member_id
        AND lpm.removed_at IS NULL
        AND lpm.role_id = ${ROLE.STUDENT}
        AND ${inactiveOrgMemberFilter(sql`lpm.profile_id`, sql`(SELECT organization_id FROM ${schema.learningPath} WHERE id = ${learningPathId})`)}
      WHERE lpc.learning_path_id = ${learningPathId} AND ${pathCourseIsActiveSql(SLOT_ALIASES)}
      GROUP BY lpc.id, lpc.requirement
    `);

    return rows.map((row) => ({
      learningPathCourseId: row.learning_path_course_id,
      requirementKind: row.requirement_kind,
      overdueCount: Number(row.overdue_count ?? 0),
      blockedCount: Number(row.blocked_count ?? 0)
    }));
  } catch (error) {
    console.error('getPathCourseRequirementStats error:', error);
    throw new Error(
      `Failed to get path course requirement stats: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** Student members with at least one course past its due date and not yet met. */
export async function countOverduePathStudents(learningPathId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [row] = await dbClient.execute<{ count: number }>(sql`
      SELECT COUNT(DISTINCT lpm.id)::int AS count
      FROM ${schema.learningPathMember} lpm
      JOIN ${schema.learningPathMemberCourse} lpmc ON lpmc.learning_path_member_id = lpm.id
      JOIN ${schema.learningPathCourse} lpc ON lpc.id = lpmc.learning_path_course_id
      JOIN ${schema.course} c ON c.id = lpc.course_id
      WHERE lpm.learning_path_id = ${learningPathId}
        AND lpm.removed_at IS NULL
        AND lpm.role_id = ${ROLE.STUDENT}
        AND ${inactiveOrgMemberFilter(sql`lpm.profile_id`, sql`(SELECT organization_id FROM ${schema.learningPath} WHERE id = ${learningPathId})`)}
        AND lpmc.completed_at IS NULL
        AND lpmc.due_at < now()
        AND ${pathCourseIsActiveSql(SLOT_ALIASES)}
    `);

    return Number(row?.count ?? 0);
  } catch (error) {
    console.error('countOverduePathStudents error:', error);
    throw new Error(
      `Failed to count overdue path students: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export interface TPathReportRow {
  memberId: string;
  profileId: string;
  fullName: string | null;
  email: string | null;
  enrolledAt: string;
  pathStatus: string;
  pathCompletedAt: string | null;
  courseId: string;
  courseTitle: string;
  coursePosition: number | null;
  requirementKind: TLearningPathRequirementKind;
  courseStatus: string;
  progressPercent: number;
  completedAt: string | null;
  dueAt: string | null;
  isOverdue: boolean;
  isBlocked: boolean;
}

/**
 * One row per student member and visible course, in member then path order: status, completion,
 * due date, overdue and requirement blocks.
 */
export async function listPathReportRows(
  learningPathId: string,
  dbClient: DbOrTxClient = db
): Promise<TPathReportRow[]> {
  try {
    const rows = await dbClient.execute<{
      member_id: string;
      profile_id: string;
      full_name: string | null;
      email: string | null;
      enrolled_at: string;
      path_status: string;
      path_completed_at: string | null;
      course_id: string;
      course_title: string;
      course_position: number | null;
      requirement_kind: TLearningPathRequirementKind;
      course_status: string | null;
      progress_percent: number | null;
      completed_at: string | null;
      due_at: string | null;
      is_overdue: boolean;
      is_blocked: boolean;
    }>(sql`
      SELECT lpm.id AS member_id, lpm.profile_id, p.fullname AS full_name, COALESCE(p.email, lpm.email) AS email,
        lpm.enrolled_at, lpm.status::text AS path_status, lpm.completed_at AS path_completed_at,
        c.id AS course_id, c.title AS course_title, ${pathCoursePositionSql(sql`lpc`)} AS course_position,
        lpc.requirement->>'kind' AS requirement_kind,
        lpmc.status::text AS course_status, lpmc.progress_percent, lpmc.completed_at, lpmc.due_at,
        (lpmc.completed_at IS NULL AND lpmc.due_at IS NOT NULL AND lpmc.due_at < now()) AS is_overdue,
        (COALESCE(lpmc.completed_at IS NULL, true) AND ${blockedOnRequiredExerciseSql()}) AS is_blocked
      FROM ${schema.learningPathMember} lpm
      JOIN ${schema.profile} p ON p.id = lpm.profile_id
      JOIN ${schema.learningPathCourse} lpc ON lpc.learning_path_id = lpm.learning_path_id
      JOIN ${schema.course} c ON c.id = lpc.course_id
      LEFT JOIN ${schema.learningPathMemberCourse} lpmc
        ON lpmc.learning_path_member_id = lpm.id AND lpmc.learning_path_course_id = lpc.id
      WHERE lpm.learning_path_id = ${learningPathId}
        AND lpm.removed_at IS NULL
        AND lpm.role_id = ${ROLE.STUDENT}
        AND ${pathCourseIsActiveSql(SLOT_ALIASES)}
      ORDER BY p.fullname NULLS LAST, lpm.id, lpc."order", lpc.added_at, lpc.course_id
    `);

    return rows.map((row) => ({
      memberId: row.member_id,
      profileId: row.profile_id,
      fullName: row.full_name,
      email: row.email,
      enrolledAt: row.enrolled_at,
      pathStatus: row.path_status,
      pathCompletedAt: row.path_completed_at,
      courseId: row.course_id,
      courseTitle: row.course_title,
      coursePosition: row.course_position,
      requirementKind: row.requirement_kind,
      courseStatus: row.course_status ?? 'LOCKED',
      progressPercent: Number(row.progress_percent ?? 0),
      completedAt: row.completed_at,
      dueAt: row.due_at,
      isOverdue: Boolean(row.is_overdue),
      isBlocked: Boolean(row.is_blocked)
    }));
  } catch (error) {
    console.error('listPathReportRows error:', error);
    throw new Error(`Failed to list path report rows: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

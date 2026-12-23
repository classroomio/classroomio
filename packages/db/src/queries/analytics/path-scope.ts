import { sql, type SQL } from 'drizzle-orm';

import {
  complianceCycleIsCompleteSql,
  courseHasNoRequiredItemsSql,
  courseIsCompleteSql,
  hasLiveNonPathGrantSql,
  liveNonPathGrantedAtSql,
  nonPathGrantedAtAsOfSql,
  pathCourseClearsOrderSql,
  pathCourseIsDoneSql,
  pathCourseIsUnlockedSql,
  previousPathCoursesClearSql
} from '../course/learner-progress';
import { pathCourseIsActiveSql } from '../learning-path/learning-path-course';
import type { AnalyticsCourseRowRules, AnalyticsScopeRef, AnalyticsStudentRules } from './types';

/**
 * The courses a learning path shows its learners, in path order. Ignores the query's course filter: whether a
 * course is open depends on every course before it.
 */
export function pathCourseSql(scope: AnalyticsScopeRef): SQL {
  return sql`
    SELECT
      lpc.id AS path_course_id,
      lpc.course_id,
      lpc."order" AS path_order,
      lpc.added_at AS path_added_at,
      lpc.requirement AS path_requirement,
      lp.sequential_unlock
    FROM learning_path_course lpc
    JOIN learning_path lp ON lp.id = lpc.learning_path_id AND lp.organization_id = ${scope.orgId}
    JOIN course co ON co.id = lpc.course_id
    WHERE lpc.learning_path_id = ${scope.id}
      AND ${pathCourseIsActiveSql({ link: sql`lpc`, course: sql`co` })}`;
}

/**
 * Whether a compliance cycle counted as done at `at`, by the rule {@link complianceCycleIsCompleteSql} applies now.
 */
function complianceCycleWasCompleteSql(cycle: SQL, at: SQL): SQL {
  return sql`(${cycle}.status = 'waived' OR (${cycle}.completed_at IS NOT NULL AND ${cycle}.valid_until > ${at}))`;
}

/**
 * When a compliance cycle was done: its completion date, or for a waived cycle the waiver date when it has none.
 */
function complianceCycleDoneAtSql(cycle: SQL): SQL {
  return sql`(CASE WHEN ${cycle}.status = 'waived' THEN COALESCE(${cycle}.completed_at, ${cycle}.waived_at) ELSE ${cycle}.completed_at END)`;
}

/**
 * When a learner reached a path course: on enrollment when courses open in any order; once every course before it was
 * completed in a sequential path; or, for a course the learner holds outside the path, when that grant was given if
 * that came first. Never before the course joined the path. Reads `path_member_course_order` columns, with
 * `previous` naming whether the earlier courses clear the order and when the last of them was completed, and `grant`
 * whether the learner holds the course outside the path and since when.
 */
function pathCourseReachedAtSql(
  ordered: SQL,
  previous: { clear: SQL; completedAt: SQL },
  grant: { held: SQL; grantedAt: SQL }
): SQL {
  const reachedInOrder = sql`GREATEST(${ordered}.member_enrolled_at, ${previous.completedAt})`;

  return sql`GREATEST(
    ${ordered}.path_added_at,
    CASE
      WHEN NOT ${ordered}.sequential_unlock THEN COALESCE(${ordered}.cached_unlocked_at, ${ordered}.member_enrolled_at)
      WHEN ${grant.held} THEN LEAST(
        ${ordered}.cached_unlocked_at,
        GREATEST(${ordered}.member_enrolled_at, ${grant.grantedAt}),
        CASE WHEN ${previous.clear} THEN ${reachedInOrder} END
      )
      ELSE ${reachedInOrder}
    END
  )`;
}

/**
 * The in-scope students' path memberships and, per course of `path_course`, whether it counts as done by the path
 * journey's rules, now and at `periodStart`. Ends with `path_member (member_id, profile_id, enrolled_at,
 * is_path_completed, path_completed_at, has_path_certificate)` and `path_member_course (profile_id, course_id,
 * is_done, done_at, is_done_at_period_start)`. An empty course is done from when the learner reached it; the
 * period-start state reads the courses' completion at `periodStart`. Expects `path_course` and `scope_student`.
 */
export function pathMemberCtes(scope: AnalyticsScopeRef, periodStart: SQL): SQL {
  const ordered = sql`ordered`;
  const recordedComplete = sql`ordered.recorded_complete`;
  const hasNoRequiredItems = sql`ordered.has_no_required_items`;
  const isUnlocked = pathCourseIsUnlockedSql({
    sequentialUnlock: sql`ordered.sequential_unlock`,
    previousClear: sql`ordered.previous_clear`,
    hasNonPathGrant: sql`ordered.has_non_path_grant`,
    recordedComplete
  });
  const isDone = pathCourseIsDoneSql({
    recordedComplete: sql`ordered.requirement_met`,
    hasNoRequiredItems,
    isUnlocked
  });
  const reachedAt = pathCourseReachedAtSql(
    ordered,
    { clear: sql`ordered.previous_clear`, completedAt: sql`ordered.previous_completed_at` },
    { held: sql`ordered.has_non_path_grant`, grantedAt: sql`ordered.non_path_granted_at` }
  );
  const recordedCompleteAtPeriodStart = sql`COALESCE(ordered.recorded_complete_at_period_start, false)`;
  const heldNonPathGrantAtPeriodStart = sql`(ordered.non_path_granted_at_period_start IS NOT NULL)`;
  const isUnlockedAtPeriodStart = pathCourseIsUnlockedSql({
    sequentialUnlock: sql`ordered.sequential_unlock`,
    previousClear: sql`ordered.previous_clear_at_period_start`,
    hasNonPathGrant: heldNonPathGrantAtPeriodStart,
    recordedComplete: recordedCompleteAtPeriodStart
  });
  const reachedAtPeriodStart = pathCourseReachedAtSql(
    ordered,
    {
      clear: sql`ordered.previous_clear_at_period_start`,
      completedAt: sql`ordered.previous_completed_at_period_start`
    },
    { held: heldNonPathGrantAtPeriodStart, grantedAt: sql`ordered.non_path_granted_at_period_start` }
  );
  const isDoneAtPeriodStart = pathCourseIsDoneSql({
    recordedComplete: sql`ordered.requirement_met_at_period_start`,
    hasNoRequiredItems,
    isUnlocked: sql`(${isUnlockedAtPeriodStart} AND reached.reached_at_period_start < ${periodStart})`
  });
  const pathOrder = sql`state.path_order, state.path_added_at, state.course_id`;
  const previousCoursesWindow = sql`PARTITION BY state.profile_id ORDER BY ${pathOrder} ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING`;
  const clearsOrder = pathCourseClearsOrderSql({
    recordedComplete: sql`state.requirement_met`,
    hasNoRequiredItems: sql`state.has_no_required_items`
  });
  const previousClear = previousPathCoursesClearSql({
    clears: clearsOrder,
    partitionBy: sql`state.profile_id`,
    orderBy: pathOrder
  });
  const clearsOrderAtPeriodStart = pathCourseClearsOrderSql({
    recordedComplete: sql`state.requirement_met_at_period_start`,
    hasNoRequiredItems: sql`state.has_no_required_items`
  });
  const previousClearAtPeriodStart = previousPathCoursesClearSql({
    clears: clearsOrderAtPeriodStart,
    partitionBy: sql`state.profile_id`,
    orderBy: pathOrder
  });
  const complianceCycleComplete = complianceCycleIsCompleteSql(sql`latest_cycle`);
  const recordedCompleteSql = courseIsCompleteSql({
    courseType: sql`co.type::text`,
    memberCompletedAt: sql`gm.completed_at`,
    complianceCycleComplete
  });
  const complianceCycleCompleteAtPeriodStart = complianceCycleWasCompleteSql(sql`period_start_cycle`, periodStart);
  const memberCompletedBeforePeriodStart = sql`(CASE WHEN gm.completed_at < ${periodStart} THEN gm.completed_at END)`;
  const recordedCompleteAtPeriodStartSql = courseIsCompleteSql({
    courseType: sql`co.type::text`,
    memberCompletedAt: memberCompletedBeforePeriodStart,
    complianceCycleComplete: complianceCycleCompleteAtPeriodStart
  });
  const hasNoRequiredItemsSql = courseHasNoRequiredItemsSql({
    lessonsTotal: sql`pct.lessons_total`,
    exercisesTotal: sql`pct.exercises_total`,
    activitiesTotal: sql`pct.activities_total`
  });
  const requirementMetSql = sql`(CASE
    WHEN pc.path_requirement->>'kind' = 'course_completion' THEN COALESCE(${recordedCompleteSql}, false)
    WHEN pc.path_requirement->>'kind' IN ('exercise', 'progress_and_exercise')
      AND NOT EXISTS (SELECT 1 FROM exercise ex WHERE ex.id = (pc.path_requirement->>'exerciseId')::uuid AND ex.course_id = pc.course_id)
      THEN COALESCE(${recordedCompleteSql}, false)
    WHEN pc.path_requirement->>'kind' IN ('progress', 'exercise', 'progress_and_exercise')
      THEN lpmc.completed_at IS NOT NULL
    ELSE ${recordedCompleteSql} OR lpmc.completed_at IS NOT NULL END)`;
  const requirementMetAtPeriodStartSql = sql`(CASE
    WHEN pc.path_requirement->>'kind' = 'course_completion' THEN COALESCE(${recordedCompleteAtPeriodStartSql}, false)
    WHEN pc.path_requirement->>'kind' IN ('exercise', 'progress_and_exercise')
      AND NOT EXISTS (SELECT 1 FROM exercise ex WHERE ex.id = (pc.path_requirement->>'exerciseId')::uuid AND ex.course_id = pc.course_id)
      THEN COALESCE(${recordedCompleteAtPeriodStartSql}, false)
    WHEN pc.path_requirement->>'kind' IN ('progress', 'exercise', 'progress_and_exercise')
      THEN COALESCE(lpmc.completed_at < ${periodStart}, false)
    ELSE COALESCE(${recordedCompleteAtPeriodStartSql}, false) OR COALESCE(lpmc.completed_at < ${periodStart}, false) END)`;
  const hasNonPathGrantSql = hasLiveNonPathGrantSql(sql`pc.course_id`, sql`pm.profile_id`);
  const nonPathGrantedAtSql = liveNonPathGrantedAtSql(sql`pc.course_id`, sql`pm.profile_id`);
  const nonPathGrantedAtPeriodStartSql = nonPathGrantedAtAsOfSql(sql`pc.course_id`, sql`pm.profile_id`, periodStart);

  return sql`
    path_member AS (
      SELECT
        lpm.id AS member_id,
        lpm.profile_id,
        lpm.enrolled_at,
        lpm.status = 'COMPLETED' AS is_path_completed,
        CASE WHEN lpm.status = 'COMPLETED' THEN lpm.completed_at END AS path_completed_at,
        EXISTS (
          SELECT 1
          FROM learning_path_certificate_issue issue
          WHERE issue.learning_path_member_id = lpm.id AND issue.status = 'valid'
        ) AS has_path_certificate
      FROM learning_path_member lpm
      JOIN scope_student sl ON sl.profile_id = lpm.profile_id
      WHERE lpm.learning_path_id = ${scope.id}
    ),
    path_course_total AS (
      SELECT
        pc.course_id,
        (SELECT COUNT(*) FROM lesson WHERE lesson.course_id = pc.course_id AND lesson.completion_policy <> 'none')
          AS lessons_total,
        (SELECT COUNT(*) FROM exercise WHERE exercise.course_id = pc.course_id AND exercise.completion_policy <> 'none')
          AS exercises_total,
        (SELECT COUNT(*) FROM course_activity WHERE course_activity.course_id = pc.course_id) AS activities_total
      FROM path_course pc
    ),
    path_member_course_state AS (
      SELECT
        pm.profile_id,
        pm.enrolled_at AS member_enrolled_at,
        pc.course_id,
        pc.path_order,
        pc.path_added_at,
        pc.sequential_unlock,
        ${recordedCompleteSql} AS recorded_complete,
        CASE WHEN co.type::text = 'COMPLIANCE' THEN ${complianceCycleDoneAtSql(sql`latest_cycle`)} ELSE gm.completed_at END
          AS recorded_completed_at,
        ${recordedCompleteAtPeriodStartSql} AS recorded_complete_at_period_start,
        CASE
          WHEN co.type::text = 'COMPLIANCE' THEN ${complianceCycleDoneAtSql(sql`period_start_cycle`)}
          ELSE ${memberCompletedBeforePeriodStart}
        END
          AS recorded_completed_at_period_start,
        lpmc.completed_at AS cached_completed_at,
        pc.path_requirement,
        ${requirementMetSql} AS requirement_met,
        ${requirementMetAtPeriodStartSql} AS requirement_met_at_period_start,
        lpmc.unlocked_at AS cached_unlocked_at,
        ${hasNoRequiredItemsSql} AS has_no_required_items,
        ${hasNonPathGrantSql} AS has_non_path_grant,
        ${nonPathGrantedAtSql} AS non_path_granted_at,
        ${nonPathGrantedAtPeriodStartSql} AS non_path_granted_at_period_start
      FROM path_member pm
      CROSS JOIN path_course pc
      JOIN course co ON co.id = pc.course_id
      JOIN path_course_total pct ON pct.course_id = pc.course_id
      LEFT JOIN groupmember gm ON gm.group_id = co.group_id AND gm.profile_id = pm.profile_id
      LEFT JOIN learning_path_member_course lpmc
        ON lpmc.learning_path_member_id = pm.member_id AND lpmc.learning_path_course_id = pc.path_course_id
      LEFT JOIN LATERAL (
        SELECT ccr.status, ccr.completed_at, ccr.valid_until, ccr.waived_at
        FROM course_completion_record ccr
        WHERE ccr.course_id = pc.course_id AND ccr.profile_id = pm.profile_id
        ORDER BY ccr.cycle_number DESC
        LIMIT 1
      ) latest_cycle ON true
      LEFT JOIN LATERAL (
        SELECT ccr.status, ccr.completed_at, ccr.valid_until, ccr.waived_at
        FROM course_completion_record ccr
        WHERE ccr.course_id = pc.course_id
          AND ccr.profile_id = pm.profile_id
          AND (ccr.completed_at < ${periodStart} OR (ccr.status = 'waived' AND ccr.waived_at < ${periodStart}))
        ORDER BY ccr.cycle_number DESC
        LIMIT 1
      ) period_start_cycle ON true
    ),
    path_member_course_order AS (
      SELECT
        state.*,
        ${previousClear} AS previous_clear,
        MAX(CASE
          WHEN state.path_requirement->>'kind' IN ('exercise', 'progress_and_exercise')
            AND NOT EXISTS (SELECT 1 FROM exercise ex WHERE ex.id = (state.path_requirement->>'exerciseId')::uuid AND ex.course_id = state.course_id)
            THEN state.recorded_completed_at
          WHEN state.path_requirement->>'kind' IN ('progress', 'exercise', 'progress_and_exercise')
            THEN state.cached_completed_at ELSE state.recorded_completed_at END) OVER (${previousCoursesWindow})
          AS previous_completed_at,
        ${previousClearAtPeriodStart} AS previous_clear_at_period_start,
        MAX(CASE
          WHEN state.path_requirement->>'kind' IN ('exercise', 'progress_and_exercise')
            AND NOT EXISTS (SELECT 1 FROM exercise ex WHERE ex.id = (state.path_requirement->>'exerciseId')::uuid AND ex.course_id = state.course_id)
            THEN state.recorded_completed_at_period_start
          WHEN state.path_requirement->>'kind' IN ('progress', 'exercise', 'progress_and_exercise')
            THEN (CASE WHEN state.cached_completed_at < ${periodStart} THEN state.cached_completed_at END)
          ELSE state.recorded_completed_at_period_start END) OVER (${previousCoursesWindow})
          AS previous_completed_at_period_start
      FROM path_member_course_state state
    ),
    path_member_course AS (
      SELECT
        ordered.profile_id,
        ordered.course_id,
        done.is_done,
        CASE WHEN done.is_done THEN COALESCE(
          CASE
            WHEN ordered.path_requirement->>'kind' IN ('exercise', 'progress_and_exercise')
              AND NOT EXISTS (SELECT 1 FROM exercise ex WHERE ex.id = (ordered.path_requirement->>'exerciseId')::uuid AND ex.course_id = ordered.course_id)
              THEN ordered.recorded_completed_at
            WHEN ordered.path_requirement->>'kind' IN ('progress', 'exercise', 'progress_and_exercise')
              THEN ordered.cached_completed_at ELSE ordered.recorded_completed_at END,
          CASE WHEN ordered.has_no_required_items THEN reached.reached_at END,
          ordered.cached_completed_at
        ) END AS done_at,
        ${isDoneAtPeriodStart} AS is_done_at_period_start
      FROM path_member_course_order ordered
      CROSS JOIN LATERAL (SELECT ${isDone} AS is_done) done
      CROSS JOIN LATERAL (SELECT ${reachedAt} AS reached_at, ${reachedAtPeriodStart} AS reached_at_period_start) reached
    )`;
}

/**
 * Enrollment rows in a learning path scope: progress also counts SCORM activities, and a course is complete when
 * the path counts it as done. Expects `path_member_course` and the course CTEs before `student_course_row`.
 */
export function pathCourseRowRules(periodStart: SQL): AnalyticsCourseRowRules {
  return {
    ctes: sql`
    path_member_activity AS (
      SELECT
        sm.group_member_id,
        COUNT(*)::int AS activities_total,
        COUNT(*) FILTER (WHERE ac.is_complete)::int AS activities_completed,
        COUNT(*) FILTER (WHERE ac.is_complete AND ac.completed_at < ${periodStart})::int
          AS activities_completed_at_period_start
      FROM scope_member sm
      JOIN course_activity ca ON ca.course_id = sm.course_id
      LEFT JOIN activity_completion ac ON ac.activity_id = ca.id AND ac.profile_id = sm.profile_id
      GROUP BY sm.group_member_id
    ),`,
    joins: sql`
      LEFT JOIN path_member_activity pma ON pma.group_member_id = sm.group_member_id
      LEFT JOIN path_member_course pmc ON pmc.profile_id = sm.profile_id AND pmc.course_id = sm.course_id`,
    totals: sql`
        SELECT
          ct.lessons_total + ct.exercises_total + COALESCE(pma.activities_total, 0) AS items_total,
          COALESCE(mlt.lessons_completed, 0) + COALESCE(met.exercises_completed, 0)
            + COALESCE(pma.activities_completed, 0) AS items_completed,
          COALESCE(mlt.lessons_completed_at_period_start, 0) + COALESCE(met.exercises_completed_at_period_start, 0)
            + COALESCE(pma.activities_completed_at_period_start, 0) AS items_completed_at_period_start`,
    completion: sql`SELECT
          pmc.done_at AS completed_at,
          COALESCE(pmc.is_done, false) AS is_done,
          COALESCE(pmc.is_done_at_period_start, false) AS is_done_at_period_start`,
    isCompleted: sql`completion.is_done`,
    isCompletedAtPeriodStart: sql`completion.is_done_at_period_start`,
    progressPct: sql`CASE WHEN totals.items_total > 0
          THEN ROUND(totals.items_completed * 100.0 / totals.items_total)
          WHEN completion.is_done THEN 100 ELSE 0 END`,
    progressPctAtPeriodStart: sql`CASE WHEN totals.items_total > 0
          THEN ROUND(totals.items_completed_at_period_start * 100.0 / totals.items_total)
          WHEN completion.is_done_at_period_start THEN 100 ELSE 0 END`
  };
}

/**
 * Learner rows in a learning path scope: courses, progress, completion and certificates follow the path. Progress is
 * the share of the in-scope courses done, 100 once the learner finished the path, and a finished learner stays
 * completed. Expects `path_member` and `path_member_course`.
 */
export function pathStudentRules(periodStart: SQL): AnalyticsStudentRules {
  const progress = sql`CASE WHEN core.is_path_completed THEN 100
          WHEN core.courses_total > 0 THEN ROUND(core.courses_completed * 100.0 / core.courses_total) ELSE 0 END`;
  const progressAtPeriodStart = sql`CASE WHEN core.completed_all_at < ${periodStart} THEN 100
          WHEN core.courses_total > 0 THEN ROUND(core.courses_completed_at_period_start * 100.0 / core.courses_total)
          ELSE 0 END`;

  return {
    ctes: sql`
    path_member_progress AS (
      SELECT
        pm.profile_id,
        pm.enrolled_at,
        pm.is_path_completed,
        pm.path_completed_at,
        CASE WHEN pm.has_path_certificate THEN 1 ELSE 0 END AS certificates,
        COUNT(pmc.course_id)::int AS courses_total,
        COUNT(pmc.course_id) FILTER (WHERE pmc.is_done)::int AS courses_completed,
        COUNT(pmc.course_id) FILTER (WHERE pmc.is_done_at_period_start)::int AS courses_completed_at_period_start
      FROM path_member pm
      LEFT JOIN path_member_course pmc
        ON pmc.profile_id = pm.profile_id AND pmc.course_id IN (SELECT course_id FROM scope_course)
      GROUP BY pm.member_id, pm.profile_id, pm.enrolled_at, pm.is_path_completed, pm.path_completed_at,
        pm.has_path_certificate
    ),`,
    coreJoin: sql`LEFT JOIN path_member_progress pmp ON pmp.profile_id = sl.profile_id`,
    coursesTotal: sql`COALESCE(MIN(pmp.courses_total), 0)::int`,
    coursesCompleted: sql`COALESCE(MIN(pmp.courses_completed), 0)::int`,
    certificates: sql`COALESCE(MIN(pmp.certificates), 0)::int`,
    firstEnrolledAt: sql`MIN(pmp.enrolled_at)`,
    completedAllAt: sql`MIN(pmp.path_completed_at)`,
    extraCoreColumns: sql`
        COALESCE(bool_or(pmp.is_path_completed), false) AS is_path_completed,
        COALESCE(MIN(pmp.courses_completed_at_period_start), 0)::int AS courses_completed_at_period_start,`,
    overallProgress: progress,
    overallProgressExisting: sql`CASE WHEN core.first_enrolled_at < ${periodStart} THEN ${progress} END`,
    overallProgressAtPeriodStart: sql`CASE WHEN core.first_enrolled_at < ${periodStart} THEN ${progressAtPeriodStart} END`,
    isCompletedAll: sql`core.is_path_completed`
  };
}

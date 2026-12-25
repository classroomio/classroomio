import { and, asc, count, eq, gte, inArray, isNull, sql, type SQL } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';
import { ROLE } from '@cio/utils/constants';
import { startOfCurrentMonthUtc } from '@cio/utils/functions';

import * as schema from '../../schema';
import type { TLearningPathMemberWithProfile } from './learning-path-member';
import { countPendingPathLearners } from './learning-path-member';
import { pathCourseIsActiveSql, pathCoursePositionSql } from './learning-path-course';
import { submissionMeetsCompletionPolicySql } from '../course/progression';
import { inactiveOrgMemberFilter } from '../analytics/scope';

/** Lookback window for "active learner" and "stuck" activity checks. */
export const ACTIVE_WINDOW_DAYS = 14;
/** Maximum stuck lessons/exercises returned per path. */
export const STUCK_ITEMS_LIMIT = 10;
/** Number of seconds in a day (24 * 60 * 60), used to convert epoch seconds into days. */
export const SECONDS_PER_DAY = 24 * 60 * 60;

/**
 * Whether a path member is still active in the path's organization: people deactivated or archived there are left
 * out of path analytics, as the analytics engine leaves them out.
 */
function pathMemberIsActiveInOrgSql(learningPathId: string, profileColumn: SQL): SQL {
  return inactiveOrgMemberFilter(
    profileColumn,
    sql`(SELECT organization_id FROM ${schema.learningPath} WHERE id = ${learningPathId})`
  );
}

/**
 * Summary statistics for a learning path.
 * Member rows always carry a profile, so student-role counts are enrolled
 * learners by construction. Invited-but-not-joined learners live outside the
 * member table (active org invites targeting the path) and are reported
 * separately via pendingInvites so rates measure learning, not recruitment.
 * Staff are reported separately via tutorsCount — like the course Students card.
 */
export interface TPathAnalyticsSummary {
  enrolled: number;
  pendingInvites: number;
  newThisMonth: number;
  tutorsCount: number;
  activeLearners: number;
  completionRate: number;
  completedCount: number;
  avgTimeToFinishDays: number | null;
}

/**
 * Per-course funnel row with completion, in-progress, and drop-off counts.
 */
export interface TPathCourseFunnelRow {
  learningPathCourseId: string;
  courseId: string;
  title: string;
  order: number;
  completedCount: number;
  inProgressCount: number;
  droppedAfterPrevious: number;
  completionRate: number;
  certificatesAwarded?: number;
}

/**
 * A lesson or exercise where learners are stuck.
 */
export interface TStuckItem {
  itemType: 'lesson' | 'exercise';
  itemId: string;
  itemTitle: string;
  courseTitle: string;
  stuckCount: number;
}

/**
 * Returns summary statistics for a learning path. Every count leaves out members who were removed from the path or
 * deactivated in the organization.
 * Enrolled = student members. Pending invites live outside the member table
 * and are counted separately, excluded from every rate denominator.
 * Active learners = student members with lesson_completion or submission activity in the last 14 days.
 * Completion rate = completed members / enrolled * 100.
 * Avg time to finish = average days between enrolledAt and completedAt for completed members.
 */
export async function getPathAnalyticsSummary(
  learningPathId: string,
  dbClient: DbOrTxClient = db
): Promise<TPathAnalyticsSummary> {
  try {
    const monthStart = startOfCurrentMonthUtc();
    const enrolledMember = and(
      eq(schema.learningPathMember.learningPathId, learningPathId),
      isNull(schema.learningPathMember.removedAt),
      pathMemberIsActiveInOrgSql(learningPathId, sql`${schema.learningPathMember.profileId}`)
    );
    const enrolledStudent = and(enrolledMember, eq(schema.learningPathMember.roleId, ROLE.STUDENT));
    const [enrolledRows, pendingCount, newRows, tutorsRows, completedRows, pathCourses] = await Promise.all([
      dbClient
        .select({ count: count(schema.learningPathMember.id) })
        .from(schema.learningPathMember)
        .where(enrolledStudent),
      countPendingPathLearners(learningPathId, dbClient),
      dbClient
        .select({ count: count(schema.learningPathMember.id) })
        .from(schema.learningPathMember)
        .where(and(enrolledStudent, gte(schema.learningPathMember.enrolledAt, monthStart.toISOString()))),
      dbClient
        .select({ count: count(schema.learningPathMember.id) })
        .from(schema.learningPathMember)
        .where(and(enrolledMember, inArray(schema.learningPathMember.roleId, [ROLE.ADMIN, ROLE.TUTOR]))),
      dbClient
        .select({ count: count(schema.learningPathMember.id) })
        .from(schema.learningPathMember)
        .where(and(enrolledStudent, eq(schema.learningPathMember.status, 'COMPLETED'))),
      dbClient
        .select({ courseId: schema.learningPathCourse.courseId })
        .from(schema.learningPathCourse)
        .innerJoin(schema.course, eq(schema.learningPathCourse.courseId, schema.course.id))
        .where(and(eq(schema.learningPathCourse.learningPathId, learningPathId), pathCourseIsActiveSql()))
    ]);

    const enrolled = Number(enrolledRows[0]?.count ?? 0);
    const pendingInvites = pendingCount;

    if (enrolled === 0) {
      return {
        enrolled: 0,
        pendingInvites,
        newThisMonth: 0,
        tutorsCount: Number(tutorsRows[0]?.count ?? 0),
        activeLearners: 0,
        completionRate: 0,
        completedCount: 0,
        avgTimeToFinishDays: null
      };
    }

    const completedCount = Number(completedRows[0]?.count ?? 0);

    // Active learners: distinct student profiles with lesson_completion or submission in last 14 days
    const fourteenDaysAgo = new Date(Date.now() - ACTIVE_WINDOW_DAYS * 24 * 60 * 60 * 1000);

    const courseIds = pathCourses.map((course) => course.courseId);

    if (courseIds.length === 0) {
      return {
        enrolled,
        pendingInvites,
        newThisMonth: Number(newRows[0]?.count ?? 0),
        tutorsCount: Number(tutorsRows[0]?.count ?? 0),
        activeLearners: 0,
        completionRate: completedCount > 0 ? Math.round((completedCount / enrolled) * 100) : 0,
        completedCount,
        avgTimeToFinishDays: null
      };
    }

    // Active learners: active path learners (student role) with lesson/submission activity in
    // the last 14 days in any path course. Scoped to student members of THIS path, and
    // submission authors resolved to profiles via groupmember (submitted_by is
    // a groupmember id, not a profile id).
    const courseIdList = sql.join(
      courseIds.map((id) => sql`${id}`),
      sql`, `
    );
    const [activeLearnersResult, avgTimeResult] = await Promise.all([
      dbClient.execute(sql`
      SELECT COUNT(DISTINCT lpm.profile_id) as count
      FROM learning_path_member lpm
      WHERE lpm.learning_path_id = ${learningPathId}
        AND lpm.removed_at IS NULL
        AND lpm.role_id = ${ROLE.STUDENT}
        AND ${pathMemberIsActiveInOrgSql(learningPathId, sql`lpm.profile_id`)}
        AND (
          EXISTS (
            SELECT 1
            FROM lesson_completion lc
            JOIN lesson l ON l.id = lc.lesson_id
            WHERE lc.profile_id = lpm.profile_id
              AND l.course_id IN (${courseIdList})
              AND lc.created_at >= ${fourteenDaysAgo.toISOString()}
          )
          OR EXISTS (
            SELECT 1
            FROM submission s
            JOIN groupmember gm ON gm.id = s.submitted_by
            WHERE gm.profile_id = lpm.profile_id
              AND s.course_id IN (${courseIdList})
              AND s.updated_at >= ${fourteenDaysAgo.toISOString()}
          )
          OR EXISTS (
            SELECT 1
            FROM scorm_sco_attempt ssa
            JOIN scorm_attempt sa ON sa.id = ssa.attempt_id
            JOIN course_activity ca ON ca.id = sa.activity_id
            WHERE sa.profile_id = lpm.profile_id
              AND ca.course_id IN (${courseIdList})
              AND ssa.last_commit_at >= ${fourteenDaysAgo.toISOString()}
          )
        )
    `),
      // Avg time to finish (completed learners only, matching the enrolled base)
      // EXTRACT(EPOCH ...) yields seconds; divide by SECONDS_PER_DAY (24 * 60 * 60 = 86400) to get days.
      dbClient.execute(sql`
      SELECT AVG(EXTRACT(EPOCH FROM (completed_at - enrolled_at)) / ${SECONDS_PER_DAY}) as avg_days
      FROM learning_path_member
      WHERE learning_path_id = ${learningPathId}
        AND removed_at IS NULL
        AND role_id = ${ROLE.STUDENT}
        AND status = 'COMPLETED'
        AND completed_at IS NOT NULL
        AND ${pathMemberIsActiveInOrgSql(learningPathId, sql`learning_path_member.profile_id`)}
    `)
    ]);

    const activeLearners = Number(activeLearnersResult[0]?.count ?? 0);

    const avgTimeToFinishDays = avgTimeResult[0]?.avg_days ? Number(avgTimeResult[0].avg_days) : null;

    return {
      enrolled,
      pendingInvites,
      newThisMonth: Number(newRows[0]?.count ?? 0),
      tutorsCount: Number(tutorsRows[0]?.count ?? 0),
      activeLearners,
      completionRate: enrolled > 0 ? Math.round((completedCount / enrolled) * 100) : 0,
      completedCount,
      avgTimeToFinishDays
    };
  } catch (error) {
    console.error('getPathAnalyticsSummary error:', error);
    throw new Error(
      `Failed to get analytics summary for learning path "${learningPathId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Returns per-course funnel stats with in-progress counts and drop-off calculations, one row per published course
 * in path order. Counts only students still on the path and active in the organization, and certificates only
 * valid path certificates.
 */
export async function getPathCourseFunnelWithDropoff(
  learningPathId: string,
  dbClient: DbOrTxClient = db
): Promise<TPathCourseFunnelRow[]> {
  try {
    const memberIsActive = pathMemberIsActiveInOrgSql(learningPathId, sql`${schema.learningPathMember.profileId}`);
    const isEnrolledStudent = sql`${schema.learningPathMember.id} IS NOT NULL AND ${schema.learningPathMember.roleId} = ${ROLE.STUDENT}`;
    const rows = await dbClient
      .select({
        learningPathCourseId: schema.learningPathCourse.id,
        courseId: schema.learningPathCourse.courseId,
        title: schema.course.title,
        order: sql<number>`${pathCoursePositionSql()}`,
        completedCount:
          sql<number>`SUM(CASE WHEN ${isEnrolledStudent} AND ${schema.learningPathMemberCourse.status} = 'COMPLETED' THEN 1 ELSE 0 END)`.as(
            'completedCount'
          ),
        inProgressCount:
          sql<number>`SUM(CASE WHEN ${isEnrolledStudent} AND ${schema.learningPathMemberCourse.status} = 'IN_PROGRESS' THEN 1 ELSE 0 END)`.as(
            'inProgressCount'
          )
      })
      .from(schema.learningPathCourse)
      .innerJoin(schema.course, eq(schema.learningPathCourse.courseId, schema.course.id))
      .leftJoin(
        schema.learningPathMemberCourse,
        and(eq(schema.learningPathMemberCourse.learningPathCourseId, schema.learningPathCourse.id))
      )
      .leftJoin(
        schema.learningPathMember,
        and(
          eq(schema.learningPathMember.id, schema.learningPathMemberCourse.learningPathMemberId),
          isNull(schema.learningPathMember.removedAt),
          memberIsActive
        )
      )
      .where(and(eq(schema.learningPathCourse.learningPathId, learningPathId), pathCourseIsActiveSql()))
      .groupBy(
        schema.learningPathCourse.id,
        schema.learningPathCourse.courseId,
        schema.course.title,
        schema.learningPathCourse.order,
        schema.learningPathCourse.addedAt
      )
      .orderBy(schema.learningPathCourse.order, schema.learningPathCourse.addedAt, schema.learningPathCourse.courseId);

    const funnel = rows.map((row) => ({
      learningPathCourseId: row.learningPathCourseId,
      courseId: row.courseId,
      title: row.title,
      order: row.order,
      completedCount: Number(row.completedCount ?? 0),
      inProgressCount: Number(row.inProgressCount ?? 0),
      droppedAfterPrevious: 0, // Computed below once the ordered rows are known
      completionRate: 0 // Computed below once total enrolled is known
    }));

    // Get total enrolled (student members) for completion rate. Pending
    // invites live outside the member table, so they stay out of every rate
    // denominator by construction.
    const [enrolledRows, certRows] = await Promise.all([
      dbClient
        .select({ count: count(schema.learningPathMember.id) })
        .from(schema.learningPathMember)
        .where(
          and(
            eq(schema.learningPathMember.learningPathId, learningPathId),
            isNull(schema.learningPathMember.removedAt),
            eq(schema.learningPathMember.roleId, ROLE.STUDENT),
            memberIsActive
          )
        ),
      dbClient
        .select({ count: count(schema.learningPathCertificateIssue.id) })
        .from(schema.learningPathCertificateIssue)
        .innerJoin(
          schema.learningPathMember,
          eq(schema.learningPathCertificateIssue.learningPathMemberId, schema.learningPathMember.id)
        )
        .where(
          and(
            eq(schema.learningPathCertificateIssue.learningPathId, learningPathId),
            eq(schema.learningPathCertificateIssue.status, 'valid'),
            isNull(schema.learningPathMember.removedAt),
            eq(schema.learningPathMember.roleId, ROLE.STUDENT),
            memberIsActive
          )
        )
    ]);
    const totalEnrolled = Number(enrolledRows[0]?.count ?? 0);
    const certificatesAwarded = Number(certRows[0]?.count ?? 0);

    // Drop-off per the funnel definition: members who completed the previous
    // course but are neither completed nor in progress in this one.
    return funnel.map((funnelRow, index) => {
      if (index === 0) {
        return {
          ...funnelRow,
          droppedAfterPrevious: 0,
          completionRate: totalEnrolled > 0 ? Math.round((funnelRow.completedCount / totalEnrolled) * 100) : 0,
          certificatesAwarded: funnel.length === 1 ? certificatesAwarded : undefined
        };
      }

      const previous = funnel[index - 1];
      const reachedThisCourse = funnelRow.completedCount + funnelRow.inProgressCount;
      const droppedAfterPrevious = Math.max(0, previous.completedCount - reachedThisCourse);

      return {
        ...funnelRow,
        droppedAfterPrevious,
        completionRate: totalEnrolled > 0 ? Math.round((funnelRow.completedCount / totalEnrolled) * 100) : 0,
        certificatesAwarded: index === funnel.length - 1 ? certificatesAwarded : undefined
      };
    });
  } catch (error) {
    console.error('getPathCourseFunnelWithDropoff error:', error);
    throw new Error(
      `Failed to get course funnel for learning path "${learningPathId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Returns every active member in a path with profile and current-course details.
 * Powers the "Student progress overview" card on the Analytics tab, mirroring
 * the course analytics students table (no pagination — client paginates).
 */
export async function getPathAnalyticsStudents(
  learningPathId: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathMemberWithProfile[]> {
  try {
    const rows = await dbClient
      .select({
        member: schema.learningPathMember,
        fullName: schema.profile.fullname,
        avatarUrl: schema.profile.avatarUrl,
        profileEmail: schema.profile.email,
        currentCourseTitle: schema.course.title,
        currentCourseOrder: pathCoursePositionSql()
      })
      .from(schema.learningPathMember)
      .leftJoin(schema.profile, eq(schema.learningPathMember.profileId, schema.profile.id))
      .leftJoin(
        schema.learningPathCourse,
        and(
          eq(schema.learningPathMember.currentCourseId, schema.learningPathCourse.courseId),
          eq(schema.learningPathCourse.learningPathId, learningPathId),
          isNull(schema.learningPathCourse.removedAt)
        )
      )
      .leftJoin(schema.course, and(eq(schema.learningPathCourse.courseId, schema.course.id), pathCourseIsActiveSql()))
      .where(
        and(
          eq(schema.learningPathMember.learningPathId, learningPathId),
          isNull(schema.learningPathMember.removedAt),
          pathMemberIsActiveInOrgSql(learningPathId, sql`${schema.learningPathMember.profileId}`)
        )
      )
      .orderBy(
        asc(schema.learningPathMember.roleId),
        asc(schema.learningPathMember.enrolledAt),
        asc(schema.learningPathMember.id)
      );

    return rows.map((row) => ({
      ...row.member,
      fullName: row.fullName,
      avatarUrl: row.avatarUrl,
      profileEmail: row.profileEmail ?? null,
      currentCourseTitle: row.currentCourseTitle,
      currentCourseOrder: row.currentCourseOrder
    }));
  } catch (error) {
    console.error('getPathAnalyticsStudents error:', error);
    throw new Error(
      `Failed to get analytics students for learning path "${learningPathId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Returns the lessons and exercises blocking the most learners in a learning path, at most `limit`, most blocked
 * first.
 *
 * A learner is stalled in a published path course when they are a student of the path who has not finished it,
 * still active in the organization, and the course has been in progress for `stuckThresholdDays` or more with no
 * lesson completion, submission or SCORM activity progress in that window. Their blocker is the first item they
 * still have to complete, in path order and then in the order the course outline shows (root items sit among the
 * sections by their own order when content is grouped): lessons and exercises whose completion rule is not none, and
 * SCORM activities. Learners held up by a SCORM activity are not listed.
 */
export async function getStuckItems(
  learningPathId: string,
  stuckThresholdDays: number = ACTIVE_WINDOW_DAYS,
  limit: number = STUCK_ITEMS_LIMIT,
  dbClient: DbOrTxClient = db
): Promise<TStuckItem[]> {
  try {
    const thresholdDate = new Date(Date.now() - stuckThresholdDays * 24 * 60 * 60 * 1000);
    const threshold = thresholdDate.toISOString();
    const safeLimit = Math.max(1, limit);

    const result = await dbClient.execute(sql`
      WITH stalled_learners AS (
        SELECT
          lpm.profile_id,
          lpc.course_id,
          lpc."order" AS course_order,
          lpc.added_at AS course_added_at,
          c.title AS course_title
        FROM learning_path_member lpm
        JOIN learning_path_member_course lpmc ON lpmc.learning_path_member_id = lpm.id
          AND lpmc.status = 'IN_PROGRESS'
          AND lpmc.started_at <= ${threshold}
        JOIN learning_path_course lpc ON lpc.id = lpmc.learning_path_course_id
        JOIN course c ON c.id = lpc.course_id AND ${pathCourseIsActiveSql({ link: sql`lpc`, course: sql`c` })}
        WHERE lpm.learning_path_id = ${learningPathId}
          AND lpm.removed_at IS NULL
          AND lpm.role_id = ${ROLE.STUDENT}
          AND lpm.status <> 'COMPLETED'
          AND ${pathMemberIsActiveInOrgSql(learningPathId, sql`lpm.profile_id`)}
          AND NOT EXISTS (
            SELECT 1
            FROM lesson_completion lc
            JOIN lesson l ON l.id = lc.lesson_id
            WHERE lc.profile_id = lpm.profile_id
              AND l.course_id = c.id
              AND lc.is_complete = true
              AND lc.created_at >= ${threshold}
          )
          AND NOT EXISTS (
            SELECT 1
            FROM submission s
            JOIN groupmember gm ON gm.id = s.submitted_by
            WHERE gm.profile_id = lpm.profile_id
              AND s.course_id = c.id
              AND s.updated_at >= ${threshold}
          )
          AND NOT EXISTS (
            SELECT 1
            FROM activity_completion ac
            JOIN course_activity ca ON ca.id = ac.activity_id
            WHERE ac.profile_id = lpm.profile_id
              AND ca.course_id = c.id
              AND ac.updated_at >= ${threshold}
          )
          AND NOT EXISTS (
            SELECT 1
            FROM scorm_sco_attempt ssa
            JOIN scorm_attempt sa ON sa.id = ssa.attempt_id
            JOIN course_activity ca ON ca.id = sa.activity_id
            WHERE sa.profile_id = lpm.profile_id
              AND ca.course_id = c.id
              AND ssa.last_commit_at >= ${threshold}
          )
      ),
      course_items AS (
        SELECT
          'lesson' AS item_type,
          l.id AS item_id,
          l.title AS item_title,
          l.course_id,
          l.section_id,
          l."order" AS item_order,
          l.created_at AS item_created_at,
          0 AS type_order
        FROM lesson l
        WHERE l.course_id IN (SELECT course_id FROM stalled_learners)
          AND l.completion_policy <> 'none'

        UNION ALL

        SELECT
          'exercise',
          ex.id,
          ex.title,
          ex.course_id,
          ex.section_id,
          ex."order",
          ex.created_at,
          1
        FROM exercise ex
        WHERE ex.course_id IN (SELECT course_id FROM stalled_learners)
          AND ex.completion_policy <> 'none'

        UNION ALL

        SELECT
          'activity',
          ca.id,
          ca.title,
          ca.course_id,
          ca.section_id,
          ca."order",
          ca.created_at,
          2
        FROM course_activity ca
        WHERE ca.course_id IN (SELECT course_id FROM stalled_learners)
      ),
      outline_items AS (
        SELECT
          ci.*,
          CASE WHEN placement.in_section THEN cs."order" ELSE COALESCE(ci.item_order, 0) END AS root_order,
          CASE WHEN placement.in_section THEN 0 ELSE 1 END AS root_kind_order,
          CASE WHEN placement.in_section THEN COALESCE(ci.item_order, 0) ELSE 0 END AS section_item_order
        FROM course_items ci
        JOIN course c ON c.id = ci.course_id
        LEFT JOIN course_section cs ON cs.id = ci.section_id
        CROSS JOIN LATERAL (
          SELECT COALESCE((c.metadata ->> 'isContentGroupingEnabled')::boolean, true) AND cs.id IS NOT NULL AS in_section
        ) placement
      ),
      uncompleted_items AS (
        SELECT
          sl.profile_id,
          sl.course_title,
          ci.item_type,
          ci.item_id,
          ci.item_title,
          ROW_NUMBER() OVER (
            PARTITION BY sl.profile_id
            ORDER BY
              sl.course_order ASC,
              sl.course_added_at ASC,
              sl.course_id ASC,
              ci.root_order ASC NULLS LAST,
              ci.root_kind_order ASC,
              ci.section_item_order ASC,
              ci.item_created_at ASC NULLS LAST,
              ci.type_order ASC,
              ci.item_id ASC
          ) AS item_rank
        FROM stalled_learners sl
        JOIN outline_items ci ON ci.course_id = sl.course_id
        WHERE (
          ci.item_type = 'lesson' AND NOT EXISTS (
            SELECT 1
            FROM lesson_completion lc
            WHERE lc.lesson_id = ci.item_id
              AND lc.profile_id = sl.profile_id
              AND lc.is_complete = true
          )
        ) OR (
          ci.item_type = 'exercise' AND NOT EXISTS (
            SELECT 1
            FROM exercise ex
            JOIN submission cs ON cs.exercise_id = ex.id
            JOIN groupmember gm ON gm.id = cs.submitted_by
            WHERE ex.id = ci.item_id
              AND gm.profile_id = sl.profile_id
              AND ${submissionMeetsCompletionPolicySql('ex', 'cs')}
          )
        ) OR (
          ci.item_type = 'activity' AND NOT EXISTS (
            SELECT 1
            FROM activity_completion ac
            WHERE ac.activity_id = ci.item_id
              AND ac.profile_id = sl.profile_id
              AND ac.is_complete = true
          )
        )
      )
      SELECT
        item_type,
        item_id::text,
        item_title,
        course_title,
        COUNT(DISTINCT profile_id)::int AS stuck_count
      FROM uncompleted_items
      WHERE item_rank = 1 AND item_type IN ('lesson', 'exercise')
      GROUP BY item_type, item_id, item_title, course_title
      ORDER BY stuck_count DESC, item_title ASC, item_id ASC
      LIMIT ${safeLimit}
    `);

    const toStuckItem = (row: Record<string, unknown>): TStuckItem => ({
      itemType: row.item_type as 'lesson' | 'exercise',
      itemId: String(row.item_id),
      itemTitle: String(row.item_title ?? ''),
      courseTitle: String(row.course_title ?? ''),
      stuckCount: Number(row.stuck_count ?? 0)
    });

    return (result as unknown as Record<string, unknown>[]).map(toStuckItem);
  } catch (error) {
    console.error('getStuckItems error:', error);
    throw new Error(
      `Failed to get stuck items for learning path "${learningPathId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

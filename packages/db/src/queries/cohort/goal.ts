import * as schema from '@db/schema';

import { and, asc, count, eq, inArray, lt, notInArray, sql, type SQL } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';

import { complianceCycleIsCompleteSql, courseIsCompleteSql } from '../course/learner-progress';
import { activeInCohortOrgSql } from './access';
import type { TCohortListPage } from './cohort';

// ─── Types ───────────────────────────────────────────────────────────────────

export type TCohortGoal = typeof schema.cohortGoal.$inferSelect;
export type TNewCohortGoal = typeof schema.cohortGoal.$inferInsert;
export type TCohortGoalAssignment = typeof schema.cohortGoalAssignment.$inferSelect;
export type TNewCohortGoalAssignment = typeof schema.cohortGoalAssignment.$inferInsert;

// ─── Goal CRUD ───────────────────────────────────────────────────────────────

export async function createCohortGoal(data: TNewCohortGoal): Promise<TCohortGoal> {
  try {
    const [goal] = await db.insert(schema.cohortGoal).values(data).returning();
    if (!goal) throw new Error('Failed to create cohort goal');

    return goal;
  } catch (error) {
    console.error('createCohortGoal error:', error);
    throw new Error(`Failed to create cohort goal: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getCohortGoalById(goalId: string, cohortId?: string): Promise<TCohortGoal | null> {
  try {
    const conditions = [eq(schema.cohortGoal.id, goalId)];
    if (cohortId) conditions.push(eq(schema.cohortGoal.cohortId, cohortId));

    const [goal] = await db
      .select()
      .from(schema.cohortGoal)
      .where(and(...conditions))
      .limit(1);

    return goal ?? null;
  } catch (error) {
    console.error('getCohortGoalById error:', error);
    throw new Error(
      `Failed to get cohort goal "${goalId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

type TCohortGoalListOptions = { includeArchived?: boolean };

const cohortGoalCondition = (cohortId: string, options: TCohortGoalListOptions) =>
  options.includeArchived
    ? eq(schema.cohortGoal.cohortId, cohortId)
    : and(eq(schema.cohortGoal.cohortId, cohortId), eq(schema.cohortGoal.status, 'active'));

export async function getCohortGoals(
  cohortId: string,
  options: TCohortGoalListOptions & { page?: TCohortListPage } = {}
): Promise<TCohortGoal[]> {
  try {
    const { page } = options;
    const query = db
      .select()
      .from(schema.cohortGoal)
      .where(cohortGoalCondition(cohortId, options))
      .orderBy(asc(schema.cohortGoal.createdAt), asc(schema.cohortGoal.id))
      .$dynamic();

    return await (page ? query.limit(page.limit).offset((page.page - 1) * page.limit) : query);
  } catch (error) {
    console.error('getCohortGoals error:', error);
    throw new Error(`Failed to list cohort goals: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function countCohortGoals(cohortId: string, options: TCohortGoalListOptions = {}): Promise<number> {
  try {
    const [row] = await db
      .select({ count: count(schema.cohortGoal.id) })
      .from(schema.cohortGoal)
      .where(cohortGoalCondition(cohortId, options));

    return Number(row?.count ?? 0);
  } catch (error) {
    console.error('countCohortGoals error:', error);
    throw new Error(`Failed to count cohort goals: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getCohortGoalsByOrg(
  organizationId: string
): Promise<Array<TCohortGoal & { cohortId: string; cohortName: string }>> {
  try {
    const result = await db
      .select({
        goal: schema.cohortGoal,
        cohortName: schema.cohort.name
      })
      .from(schema.cohortGoal)
      .innerJoin(schema.cohort, eq(schema.cohortGoal.cohortId, schema.cohort.id))
      .where(and(eq(schema.cohort.organizationId, organizationId), eq(schema.cohortGoal.status, 'active')));

    return result.map((row) => ({ ...row.goal, cohortName: row.cohortName }));
  } catch (error) {
    console.error('getCohortGoalsByOrg error:', error);
    throw new Error(`Failed to list goals for org: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Every active goal across every org. Used by the daily cron sweep. */
export async function listAllActiveCohortGoals(): Promise<TCohortGoal[]> {
  try {
    return await db.select().from(schema.cohortGoal).where(eq(schema.cohortGoal.status, 'active'));
  } catch (error) {
    console.error('listAllActiveCohortGoals error:', error);
    throw new Error(`Failed to list active goals: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export const COHORT_GOAL_OPEN_ASSIGNMENT_STATUSES = ['not_started', 'in_progress', 'at_risk', 'overdue'] as const;
export const COHORT_GOAL_CLOSED_ASSIGNMENT_STATUSES = ['completed', 'waived'] as const;
export const COHORT_GOAL_MAX_BULK_REMINDERS = 500;

export type CohortGoalReminderContext = {
  assignment: TCohortGoalAssignment;
  goal: TCohortGoal;
  profileId: string;
  email: string | null;
  cohortId: string;
  cohortName: string;
  organizationId: string;
  organizationName: string;
  organizationSiteName: string | null;
  organizationCustomDomain: string | null;
  organizationIsCustomDomainVerified: boolean | null;
  organizationAvatarUrl: string | null;
  organizationTheme: string | null;
};

function selectReminderContexts(dbClient: DbOrTxClient, where: SQL | undefined) {
  return dbClient
    .select({
      assignment: schema.cohortGoalAssignment,
      goal: schema.cohortGoal,
      profileId: schema.cohortMember.profileId,
      email: sql<string | null>`COALESCE(${schema.profile.email}, ${schema.cohortMember.email})`,
      cohortId: schema.cohort.id,
      cohortName: schema.cohort.name,
      organizationId: schema.organization.id,
      organizationName: schema.organization.name,
      organizationSiteName: schema.organization.siteName,
      organizationCustomDomain: schema.organization.customDomain,
      organizationIsCustomDomainVerified: schema.organization.isCustomDomainVerified,
      organizationAvatarUrl: schema.organization.avatarUrl,
      organizationTheme: schema.organization.theme
    })
    .from(schema.cohortGoalAssignment)
    .innerJoin(schema.cohortMember, eq(schema.cohortGoalAssignment.cohortMemberId, schema.cohortMember.id))
    .innerJoin(schema.cohortGoal, eq(schema.cohortGoalAssignment.goalId, schema.cohortGoal.id))
    .innerJoin(schema.cohort, eq(schema.cohortGoal.cohortId, schema.cohort.id))
    .innerJoin(schema.organization, eq(schema.cohort.organizationId, schema.organization.id))
    .leftJoin(schema.profile, eq(schema.cohortMember.profileId, schema.profile.id))
    .where(where);
}

type ReminderContextRow = Awaited<ReturnType<typeof selectReminderContexts>>[number];

function toReminderContexts(rows: ReminderContextRow[]): CohortGoalReminderContext[] {
  return rows.flatMap((row) => (row.profileId ? [{ ...row, profileId: row.profileId }] : []));
}

/**
 * Every open assignment on an active goal. The scan decides which ones are due a reminder today.
 */
export async function listAssignmentsForReminderScan(
  dbClient: DbOrTxClient = db
): Promise<CohortGoalReminderContext[]> {
  try {
    const rows = await selectReminderContexts(
      dbClient,
      and(
        eq(schema.cohortGoal.status, 'active'),
        inArray(schema.cohortGoalAssignment.status, [...COHORT_GOAL_OPEN_ASSIGNMENT_STATUSES])
      )
    );

    return toReminderContexts(rows);
  } catch (error) {
    console.error('listAssignmentsForReminderScan error:', error);
    throw new Error(
      `Failed to list assignments for reminder scan: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Where the previous page of overdue assignments stopped, so the next page can continue past it. Both values come
 * from the last row of that page.
 */
export type CohortGoalReminderCursor = { dueDate: string; assignmentId: string };

/**
 * One page of overdue, still-open assignments on the cohort's active goals, oldest due date first, optionally limited
 * to goals that cover one course and to one learner. `nextCursor` is set when more rows follow this page.
 */
export async function listOverdueAssignmentReminderContexts(
  cohortId: string,
  filters: { courseId?: string; profileId?: string },
  cursor?: CohortGoalReminderCursor,
  dbClient: DbOrTxClient = db
): Promise<{ contexts: CohortGoalReminderContext[]; nextCursor: CohortGoalReminderCursor | null }> {
  const courseCondition = filters.courseId
    ? sql`(jsonb_array_length(${schema.cohortGoal.courseIds}) = 0 OR ${schema.cohortGoal.courseIds} ? ${filters.courseId})`
    : undefined;
  const learnerCondition = filters.profileId ? eq(schema.cohortMember.profileId, filters.profileId) : undefined;
  const cursorCondition = cursor
    ? sql`(${schema.cohortGoalAssignment.dueDate}, ${schema.cohortGoalAssignment.id}) > (${cursor.dueDate}::timestamptz, ${cursor.assignmentId}::uuid)`
    : undefined;

  try {
    const rows = await selectReminderContexts(
      dbClient,
      and(
        eq(schema.cohortGoal.cohortId, cohortId),
        eq(schema.cohortGoal.status, 'active'),
        lt(schema.cohortGoalAssignment.dueDate, sql`now()`),
        notInArray(schema.cohortGoalAssignment.status, [...COHORT_GOAL_CLOSED_ASSIGNMENT_STATUSES]),
        courseCondition,
        learnerCondition,
        cursorCondition
      )
    )
      .orderBy(asc(schema.cohortGoalAssignment.dueDate), asc(schema.cohortGoalAssignment.id))
      .limit(COHORT_GOAL_MAX_BULK_REMINDERS + 1);

    const hasMore = rows.length > COHORT_GOAL_MAX_BULK_REMINDERS;
    const pageRows = hasMore ? rows.slice(0, COHORT_GOAL_MAX_BULK_REMINDERS) : rows;
    const lastRow = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && lastRow?.assignment.dueDate
        ? { dueDate: lastRow.assignment.dueDate, assignmentId: lastRow.assignment.id }
        : null;

    return { contexts: toReminderContexts(pageRows), nextCursor };
  } catch (error) {
    console.error('listOverdueAssignmentReminderContexts error:', error);
    throw new Error(`Failed to list overdue assignments: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function updateCohortGoal(
  cohortId: string,
  goalId: string,
  data: Partial<TNewCohortGoal>
): Promise<TCohortGoal | null> {
  try {
    const [updated] = await db
      .update(schema.cohortGoal)
      .set({ ...data, updatedAt: sql`now()` })
      .where(and(eq(schema.cohortGoal.id, goalId), eq(schema.cohortGoal.cohortId, cohortId)))
      .returning();

    return updated ?? null;
  } catch (error) {
    console.error('updateCohortGoal error:', error);
    throw new Error(
      `Failed to update cohort goal "${goalId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function deleteCohortGoal(cohortId: string, goalId: string): Promise<TCohortGoal | null> {
  try {
    const [deleted] = await db
      .delete(schema.cohortGoal)
      .where(and(eq(schema.cohortGoal.id, goalId), eq(schema.cohortGoal.cohortId, cohortId)))
      .returning();

    return deleted ?? null;
  } catch (error) {
    console.error('deleteCohortGoal error:', error);
    throw new Error(
      `Failed to delete cohort goal "${goalId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

// ─── Goal Assignments ────────────────────────────────────────────────────────

export async function upsertCohortGoalAssignments(rows: TNewCohortGoalAssignment[]): Promise<TCohortGoalAssignment[]> {
  if (rows.length === 0) return [];

  try {
    return await db
      .insert(schema.cohortGoalAssignment)
      .values(rows)
      .onConflictDoUpdate({
        target: [schema.cohortGoalAssignment.goalId, schema.cohortGoalAssignment.cohortMemberId],
        set: {
          dueDate: sql`excluded.due_date`,
          status: sql`excluded.status`,
          completedCount: sql`excluded.completed_count`,
          requiredCount: sql`excluded.required_count`,
          completedAt: sql`excluded.completed_at`,
          lastEvaluatedAt: sql`excluded.last_evaluated_at`,
          updatedAt: sql`now()`
        }
      })
      .returning();
  } catch (error) {
    console.error('upsertCohortGoalAssignments error:', error);
    throw new Error(`Failed to upsert goal assignments: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getCohortGoalAssignments(goalId: string): Promise<TCohortGoalAssignment[]> {
  try {
    return await db.select().from(schema.cohortGoalAssignment).where(eq(schema.cohortGoalAssignment.goalId, goalId));
  } catch (error) {
    console.error('getCohortGoalAssignments error:', error);
    throw new Error(`Failed to get goal assignments: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getAssignmentsForCohortMembers(cohortMemberIds: string[]): Promise<TCohortGoalAssignment[]> {
  if (cohortMemberIds.length === 0) return [];

  try {
    return await db
      .select()
      .from(schema.cohortGoalAssignment)
      .where(inArray(schema.cohortGoalAssignment.cohortMemberId, cohortMemberIds));
  } catch (error) {
    console.error('getAssignmentsForCohortMembers error:', error);
    throw new Error(`Failed to get goal assignments: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getAssignmentsForProfile(profileId: string): Promise<
  Array<
    TCohortGoalAssignment & {
      goal: TCohortGoal;
      cohortId: string;
      cohortName: string;
    }
  >
> {
  try {
    const result = await db
      .select({
        assignment: schema.cohortGoalAssignment,
        goal: schema.cohortGoal,
        cohortId: schema.cohort.id,
        cohortName: schema.cohort.name
      })
      .from(schema.cohortGoalAssignment)
      .innerJoin(schema.cohortMember, eq(schema.cohortGoalAssignment.cohortMemberId, schema.cohortMember.id))
      .innerJoin(schema.cohortGoal, eq(schema.cohortGoalAssignment.goalId, schema.cohortGoal.id))
      .innerJoin(schema.cohort, eq(schema.cohortGoal.cohortId, schema.cohort.id))
      .where(
        and(eq(schema.cohortMember.profileId, profileId), eq(schema.cohortGoal.status, 'active'), activeInCohortOrgSql)
      );

    return result.map((row) => ({
      ...row.assignment,
      goal: row.goal,
      cohortId: row.cohortId,
      cohortName: row.cohortName
    }));
  } catch (error) {
    console.error('getAssignmentsForProfile error:', error);
    throw new Error(
      `Failed to get goal assignments for profile: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Per-goal status counts for a cohort (used by dashboard tiles).
 */
export async function countAssignmentsByStatus(goalIds: string[]): Promise<Map<string, Record<string, number>>> {
  if (goalIds.length === 0) return new Map();

  try {
    const rows = await db
      .select({
        goalId: schema.cohortGoalAssignment.goalId,
        status: schema.cohortGoalAssignment.status,
        count: sql<number>`count(*)::int`.as('count')
      })
      .from(schema.cohortGoalAssignment)
      .where(inArray(schema.cohortGoalAssignment.goalId, goalIds))
      .groupBy(schema.cohortGoalAssignment.goalId, schema.cohortGoalAssignment.status);

    const map = new Map<string, Record<string, number>>();
    for (const row of rows) {
      const bucket = map.get(row.goalId) ?? {};
      bucket[row.status] = Number(row.count) || 0;
      map.set(row.goalId, bucket);
    }

    return map;
  } catch (error) {
    console.error('countAssignmentsByStatus error:', error);
    throw new Error(`Failed to count goal assignments: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

// ─── Evaluator Inputs ────────────────────────────────────────────────────────

/**
 * For each (profile, course) pair, return the most recent course_completion_record
 * (cycle-aware compliance status) plus optional score. Used by the goal evaluator.
 */
export async function getLatestCompletionRecordsForProfilesAndCourses(
  profileIds: string[],
  courseIds: string[]
): Promise<
  Array<{ profileId: string; courseId: string; status: string; score: number | null; completedAt: string | null }>
> {
  if (profileIds.length === 0 || courseIds.length === 0) return [];

  try {
    const rows = await db
      .select({
        profileId: schema.courseCompletionRecord.profileId,
        courseId: schema.courseCompletionRecord.courseId,
        status: schema.courseCompletionRecord.status,
        score: schema.courseCompletionRecord.score,
        completedAt: schema.courseCompletionRecord.completedAt,
        cycleNumber: schema.courseCompletionRecord.cycleNumber
      })
      .from(schema.courseCompletionRecord)
      .where(
        and(
          inArray(schema.courseCompletionRecord.profileId, profileIds),
          inArray(schema.courseCompletionRecord.courseId, courseIds)
        )
      );

    const latest = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      const key = `${row.profileId}:${row.courseId}`;
      const prev = latest.get(key);
      if (!prev || (row.cycleNumber ?? 0) > (prev.cycleNumber ?? 0)) {
        latest.set(key, row);
      }
    }

    return [...latest.values()].map((row) => ({
      profileId: row.profileId,
      courseId: row.courseId,
      status: row.status,
      score: row.score ?? null,
      completedAt: row.completedAt ?? null
    }));
  } catch (error) {
    console.error('getLatestCompletionRecordsForProfilesAndCourses error:', error);
    throw new Error(`Failed to load completion records: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * `profileId:courseId` keys for every listed course each learner completed,
 * as completion evaluation recorded it: `courseIsCompleteSql` over the
 * member's `completed_at` and their current compliance cycle. The same rule
 * the certificates list, My Learning and the People page read.
 */
export async function getRecordedCourseCompletions(
  profileIds: string[],
  courseIds: string[],
  dbClient: DbOrTxClient = db
): Promise<Set<string>> {
  if (profileIds.length === 0 || courseIds.length === 0) return new Set();

  try {
    const courseIsComplete = courseIsCompleteSql({
      courseType: sql`c.type::text`,
      memberCompletedAt: sql`gm.completed_at`,
      complianceCycleComplete: complianceCycleIsCompleteSql(sql`current_cycle`)
    });
    const listedCourseIds = sql.join(
      courseIds.map((courseId) => sql`${courseId}`),
      sql`, `
    );
    const listedProfileIds = sql.join(
      profileIds.map((profileId) => sql`${profileId}`),
      sql`, `
    );

    const rows = await dbClient.execute<{ profile_id: string; course_id: string }>(sql`
      SELECT gm.profile_id, c.id AS course_id
      FROM ${schema.course} c
      JOIN ${schema.groupmember} gm ON gm.group_id = c.group_id AND gm.profile_id IN (${listedProfileIds})
      LEFT JOIN LATERAL (
        SELECT ccr.status, ccr.completed_at, ccr.valid_until
        FROM ${schema.courseCompletionRecord} ccr
        WHERE ccr.course_id = c.id AND ccr.profile_id = gm.profile_id
        ORDER BY ccr.cycle_number DESC
        LIMIT 1
      ) current_cycle ON true
      WHERE c.id IN (${listedCourseIds}) AND ${courseIsComplete}
    `);

    return new Set(rows.map((row) => `${row.profile_id}:${row.course_id}`));
  } catch (error) {
    console.error('getRecordedCourseCompletions error:', error);
    throw new Error(
      `Failed to load recorded course completions: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * For score / pass_rate goals: pull the highest score per (profile, course)
 * across compliance records (which already store the assessment score).
 */
export async function getMaxScoresForProfilesAndCourses(
  profileIds: string[],
  courseIds: string[]
): Promise<Map<string, number>> {
  if (profileIds.length === 0 || courseIds.length === 0) return new Map();

  try {
    const rows = await db
      .select({
        profileId: schema.courseCompletionRecord.profileId,
        courseId: schema.courseCompletionRecord.courseId,
        maxScore: sql<number | null>`MAX(${schema.courseCompletionRecord.score})`.as('maxScore')
      })
      .from(schema.courseCompletionRecord)
      .where(
        and(
          inArray(schema.courseCompletionRecord.profileId, profileIds),
          inArray(schema.courseCompletionRecord.courseId, courseIds)
        )
      )
      .groupBy(schema.courseCompletionRecord.profileId, schema.courseCompletionRecord.courseId);

    const map = new Map<string, number>();
    for (const row of rows) {
      if (row.maxScore == null) continue;
      map.set(`${row.profileId}:${row.courseId}`, Number(row.maxScore));
    }

    return map;
  } catch (error) {
    console.error('getMaxScoresForProfilesAndCourses error:', error);
    throw new Error(`Failed to load scores: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

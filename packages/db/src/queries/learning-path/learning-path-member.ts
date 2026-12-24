import { and, asc, count, desc, eq, gt, ilike, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';

import { db, type DbOrTxClient } from '@db/drizzle';
import { ROLE } from '@cio/utils/constants';
import { membershipKey } from '@cio/utils';

import * as schema from '../../schema';
import type {
  TLearningPath,
  TLearningPathMember,
  TLearningPathMemberCourse,
  TNewLearningPathMember,
  TNewLearningPathMemberCourse
} from '../../types';
import { TPathMembersQuery } from '@cio/utils';
import { toContainsPattern } from '@db/utils/like-pattern';
import { pathCourseIsActiveSql, pathCoursePositionSql } from './learning-path-course';

export interface TLearningPathMemberWithProfile extends TLearningPathMember {
  fullName?: string | null;
  avatarUrl?: string | null;
  profileEmail?: string | null;
  currentCourseTitle?: string | null;
  currentCourseOrder?: number | null;
  /** Earliest due date among visible courses whose requirement is not met yet. */
  nextDueAt?: string | null;
}

export interface TListMembersResult {
  data: TLearningPathMemberWithProfile[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  /** Enrolled student members, unfiltered by table search/filters. */
  enrolledTotal: number;
}

export interface TEnrolledLearningPath {
  member: TLearningPathMember;
  learningPath: TLearningPath;
}

export interface TPathMemberCourseDetail {
  learningPathCourseId: string;
  courseId: string;
  title: string;
  order: number;
  status: TLearningPathMemberCourse['status'];
  progressPercent: number;
  lessonsCompleted: number;
  lessonsTotal: number;
  exercisesCompleted: number;
  exercisesTotal: number;
  startedAt: string | null;
  completedAt: string | null;
  updatedAt: string | null;
  dueAt: string | null;
  unlockedAt: string | null;
}

export interface TPathMemberDetail {
  member: TLearningPathMemberWithProfile;
  courses: TPathMemberCourseDetail[];
}

/**
 * ON CONFLICT updates for re-activating a soft-removed member: the cached
 * progress (status, percent, counts, current course, dates) restarts from
 * scratch and is recomputed by the progress sync that enrollment schedules.
 * A member who had completed the path keeps their whole cache, completion
 * included: a finished path never comes back unfinished. Issued certificates
 * are kept. Rows that were never removed keep their cache. Postgres evaluates
 * every SET against the old row, so `removed_at` here is the value before
 * this upsert clears it.
 */
function resetCacheWhenReactivatedSet() {
  const restartsCache = sql`${schema.learningPathMember.removedAt} IS NOT NULL AND ${schema.learningPathMember.status} <> 'COMPLETED'`;

  return {
    status: sql`CASE WHEN ${restartsCache} THEN 'NOT_STARTED'::"LEARNING_PATH_MEMBER_STATUS" ELSE ${schema.learningPathMember.status} END`,
    progressPercent: sql`CASE WHEN ${restartsCache} THEN 0 ELSE ${schema.learningPathMember.progressPercent} END`,
    completedCourseCount: sql`CASE WHEN ${restartsCache} THEN 0 ELSE ${schema.learningPathMember.completedCourseCount} END`,
    currentCourseId: sql`CASE WHEN ${restartsCache} THEN NULL ELSE ${schema.learningPathMember.currentCourseId} END`,
    startedAt: sql`CASE WHEN ${restartsCache} THEN NULL ELSE ${schema.learningPathMember.startedAt} END`,
    completedAt: sql`CASE WHEN ${restartsCache} THEN NULL ELSE ${schema.learningPathMember.completedAt} END`,
    enrolledAt: sql`CASE WHEN ${restartsCache} THEN NOW() ELSE ${schema.learningPathMember.enrolledAt} END`
  };
}

/**
 * Enrolls a member into a learning path. Requires a profile
 * If the member was previously soft-removed, re-enrolling clears removedAt.
 */
export async function enrollMember(
  data: TNewLearningPathMember,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathMember> {
  try {
    const [member] = await dbClient
      .insert(schema.learningPathMember)
      .values(data)
      .onConflictDoUpdate({
        target: [schema.learningPathMember.learningPathId, schema.learningPathMember.profileId],
        set: {
          ...resetCacheWhenReactivatedSet(),
          removedAt: null,
          roleId: data.roleId ?? sql`${schema.learningPathMember.roleId}`
        }
      })
      .returning();

    if (!member) {
      throw new Error('Failed to enroll member');
    }

    return member;
  } catch (error) {
    console.error('enrollMember error:', error);
    throw new Error(
      `Failed to enroll member in learning path: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Bulk-only member upsert for queued adds. A removal that lands after the
 * enqueue time wins: the row is left removed and nothing is returned, so the
 * caller can report REMOVED_SINCE_ENQUEUE instead of resurrecting the member.
 * Removals from before the enqueue are re-enrolled. An already-active member
 * keeps their current role.
 *
 * @param enqueuedAt ISO timestamp captured when the bulk add was enqueued
 * @returns The member row, or null when a newer removal stands
 */
export async function enrollBulkMember(
  data: TNewLearningPathMember,
  enqueuedAt: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathMember | null> {
  try {
    const [member] = await dbClient
      .insert(schema.learningPathMember)
      .values(data)
      .onConflictDoUpdate({
        target: [schema.learningPathMember.learningPathId, schema.learningPathMember.profileId],
        set: {
          ...resetCacheWhenReactivatedSet(),
          removedAt: null,
          roleId: sql`CASE WHEN ${schema.learningPathMember.removedAt} IS NULL THEN ${schema.learningPathMember.roleId} ELSE EXCLUDED.role_id END`
        },
        setWhere: sql`${schema.learningPathMember.removedAt} IS NULL OR ${schema.learningPathMember.removedAt} < ${enqueuedAt}`
      })
      .returning();

    return member ?? null;
  } catch (error) {
    console.error('enrollBulkMember error:', error);
    throw new Error(
      `Failed to bulk-enroll member in learning path: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Rule-enrollment member upsert. An active member who is no longer a student (an admin promoted
 * them to tutor after the rule picked its targets) keeps their role and nothing is returned, so
 * the caller skips them instead of demoting them back to student. A soft-removed member is
 * re-enrolled as a student.
 */
export async function enrollRuleMember(
  data: TNewLearningPathMember,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathMember | null> {
  try {
    const [member] = await dbClient
      .insert(schema.learningPathMember)
      .values(data)
      .onConflictDoUpdate({
        target: [schema.learningPathMember.learningPathId, schema.learningPathMember.profileId],
        set: {
          ...resetCacheWhenReactivatedSet(),
          removedAt: null,
          roleId: sql`CASE WHEN ${schema.learningPathMember.removedAt} IS NULL THEN ${schema.learningPathMember.roleId} ELSE EXCLUDED.role_id END`
        },
        setWhere: sql`${schema.learningPathMember.removedAt} IS NOT NULL OR ${schema.learningPathMember.roleId} = ${ROLE.STUDENT}`
      })
      .returning();

    return member ?? null;
  } catch (error) {
    console.error('enrollRuleMember error:', error);
    throw new Error(
      `Failed to enroll rule member in learning path: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Fetches an active member record for a given path and profile.
 */
export async function getMemberByPathAndProfile(
  learningPathId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathMember | null> {
  try {
    const [member] = await dbClient
      .select()
      .from(schema.learningPathMember)
      .where(
        and(
          eq(schema.learningPathMember.learningPathId, learningPathId),
          eq(schema.learningPathMember.profileId, profileId),
          isNull(schema.learningPathMember.removedAt)
        )
      )
      .limit(1);

    return member || null;
  } catch (error) {
    console.error('getMemberByPathAndProfile error:', error);
    throw new Error(
      `Failed to get member for path "${learningPathId}" and profile "${profileId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Returns the set of active (pathId, profileId) memberships for the given pairs.
 * Keys use {@link membershipKey} so audience imports can skip already-enrolled profiles.
 */
export async function getExistingPathMembers(
  pairs: Array<{ learningPathId: string; profileId: string }>,
  dbClient: DbOrTxClient = db
): Promise<Set<string>> {
  if (pairs.length === 0) {
    return new Set();
  }

  try {
    const pathIds = [...new Set(pairs.map((pair) => pair.learningPathId))];
    const profileIds = [...new Set(pairs.map((pair) => pair.profileId))];

    const rows = await dbClient
      .select({
        learningPathId: schema.learningPathMember.learningPathId,
        profileId: schema.learningPathMember.profileId
      })
      .from(schema.learningPathMember)
      .where(
        and(
          inArray(schema.learningPathMember.learningPathId, pathIds),
          inArray(schema.learningPathMember.profileId, profileIds),
          isNull(schema.learningPathMember.removedAt)
        )
      );

    return new Set(
      rows
        .filter((row): row is { learningPathId: string; profileId: string } =>
          Boolean(row.learningPathId && row.profileId)
        )
        .map((row) => membershipKey(row.learningPathId, row.profileId))
    );
  } catch (error) {
    console.error('getExistingPathMembers error:', error);
    throw new Error(
      `Failed to check existing learning path members: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Fetches a learning path member by member UUID.
 */
export async function getMemberById(
  memberId: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathMember | null> {
  try {
    const [member] = await dbClient
      .select()
      .from(schema.learningPathMember)
      .where(eq(schema.learningPathMember.id, memberId))
      .limit(1);

    return member || null;
  } catch (error) {
    console.error('getMemberById error:', error);
    throw new Error(`Failed to get member "${memberId}": ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Returns every active (non-removed) member of a path with the fields the
 * course-add backfill needs: row id for progress backfill, profileId/roleId
 * to grant the new course to student profiles.
 * Unpaginated by design — the paginated member list would silently drop
 * members on larger paths. Order is unspecified; callers only need the set.
 */
export async function listActivePathMemberIds(
  learningPathId: string,
  dbClient: DbOrTxClient = db
): Promise<Array<{ id: string; profileId: string | null; roleId: number }>> {
  try {
    const rows = await dbClient
      .select({
        id: schema.learningPathMember.id,
        profileId: schema.learningPathMember.profileId,
        roleId: schema.learningPathMember.roleId
      })
      .from(schema.learningPathMember)
      .where(
        and(eq(schema.learningPathMember.learningPathId, learningPathId), isNull(schema.learningPathMember.removedAt))
      );

    return rows;
  } catch (error) {
    console.error('listActivePathMemberIds error:', error);
    throw new Error(
      `Failed to list active members for learning path "${learningPathId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Active org-invite filter for a learning path. The app never creates
 * profile-less path-member rows (email invites enroll on acceptance), so
 * invited-but-not-joined learners live as org invites whose metadata targets
 * the path. Active = not revoked, not accepted, not expired — mirroring
 * `getActivePendingOrgInvitesForEmail`.
 */
function pendingPathInviteCondition(learningPathId: string) {
  return and(
    eq(schema.organizationInvite.type, 'EMAIL'),
    eq(schema.organizationInvite.roleId, ROLE.STUDENT),
    eq(schema.organizationInvite.isRevoked, false),
    isNull(schema.organizationInvite.acceptedAt),
    gt(schema.organizationInvite.expiresAt, sql`NOW()`),
    sql`${schema.organizationInvite.metadata} @> ${JSON.stringify({ pathIds: [learningPathId] })}::jsonb`,
    sql`NOT EXISTS (
      SELECT 1 FROM ${schema.learningPathMember} lpm
      JOIN ${schema.profile} p ON p.id = lpm.profile_id
      WHERE lpm.learning_path_id = ${learningPathId}
        AND lpm.removed_at IS NULL
        AND lower(p.email) = lower(${schema.organizationInvite.email})
    )`
  );
}

/**
 * Counts learners invited to a path that have not joined yet: active org
 * invites targeting the path. Email-only member rows are never created
 * (enrollMember requires a profile), so org invites are the only source.
 */
export async function countPendingPathLearners(learningPathId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [inviteRows] = await Promise.all([
      dbClient
        .select({ count: count(schema.organizationInvite.id) })
        .from(schema.organizationInvite)
        .where(pendingPathInviteCondition(learningPathId))
    ]);

    return Number(inviteRows[0]?.count ?? 0);
  } catch (error) {
    console.error('countPendingPathLearners error:', error);
    throw new Error(
      `Failed to count pending learners for learning path "${learningPathId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Counts joined students in a learning path (tutors and removed rows excluded).
 * Feeds the path's learner count on the public and admin detail pages.
 */
export async function countActivePathStudents(learningPathId: string, dbClient: DbOrTxClient = db): Promise<number> {
  try {
    const [row] = await dbClient
      .select({ count: count(schema.learningPathMember.id) })
      .from(schema.learningPathMember)
      .where(
        and(
          eq(schema.learningPathMember.learningPathId, learningPathId),
          eq(schema.learningPathMember.roleId, ROLE.STUDENT),
          isNull(schema.learningPathMember.removedAt)
        )
      );

    return Number(row?.count ?? 0);
  } catch (error) {
    console.error('countActivePathStudents error:', error);
    throw new Error(
      `Failed to count active students for learning path "${learningPathId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** Earliest open due date of a member row among learner-visible courses. */
function memberNextDueAtSql(): SQL<string | null> {
  return sql<string | null>`(
    SELECT MIN(lpmc.due_at)
    FROM ${schema.learningPathMemberCourse} lpmc
    JOIN ${schema.learningPathCourse} lpc ON lpc.id = lpmc.learning_path_course_id
    JOIN ${schema.course} c ON c.id = lpc.course_id
    WHERE lpmc.learning_path_member_id = ${schema.learningPathMember.id}
      AND lpmc.completed_at IS NULL
      AND lpmc.due_at IS NOT NULL
      AND ${pathCourseIsActiveSql({ link: sql`lpc`, course: sql`c` })}
  )`;
}

/** Whether a member row holds a live source of the given kind, or of the given rule. */
function memberHasSourceSql(filter: { source?: string; ruleId?: string }): SQL<boolean> {
  return sql<boolean>`EXISTS (
    SELECT 1 FROM ${schema.learningPathMemberSource} lpms
    WHERE lpms.learning_path_member_id = ${schema.learningPathMember.id}
      AND lpms.revoked_at IS NULL
      ${filter.source ? sql`AND lpms.source = ${filter.source}` : sql``}
      ${filter.ruleId ? sql`AND lpms.rule_id = ${filter.ruleId}` : sql``}
  )`;
}

/**
 * Lists active members in a learning path with profile details.
 * Returns paginated result with total count.
 */
export async function listLearningPathMembers(
  learningPathId: string,
  options?: TPathMembersQuery,
  dbClient: DbOrTxClient = db
): Promise<TListMembersResult> {
  try {
    const page = options?.page ?? 1;
    const limit = options?.limit ?? 20;
    const searchPattern = options?.search ? toContainsPattern(options.search) : '';

    const whereConditions = [
      eq(schema.learningPathMember.learningPathId, learningPathId),
      isNull(schema.learningPathMember.removedAt),
      options?.status ? eq(schema.learningPathMember.status, options.status) : undefined,
      options?.roleId !== undefined ? eq(schema.learningPathMember.roleId, options.roleId) : undefined,
      options?.overdue ? sql`${memberNextDueAtSql()} < now()` : undefined,
      options?.source || options?.ruleId
        ? memberHasSourceSql({ source: options.source, ruleId: options.ruleId })
        : undefined,
      options?.search
        ? or(
            ilike(schema.profile.fullname, searchPattern),
            ilike(schema.profile.email, searchPattern),
            ilike(schema.learningPathMember.email, searchPattern)
          )
        : undefined
    ];

    // Run the filtered count (for pagination), enrolled count (for the
    // subtitle), and the paged data fetch in parallel.
    const [totalRows, enrolledRows, rows] = await Promise.all([
      dbClient
        .select({ count: count(schema.learningPathMember.id) })
        .from(schema.learningPathMember)
        .leftJoin(schema.profile, eq(schema.learningPathMember.profileId, schema.profile.id))
        .where(and(...whereConditions)),
      dbClient
        .select({ count: count(schema.learningPathMember.id) })
        .from(schema.learningPathMember)
        .where(
          and(
            eq(schema.learningPathMember.learningPathId, learningPathId),
            isNull(schema.learningPathMember.removedAt),
            eq(schema.learningPathMember.roleId, ROLE.STUDENT)
          )
        ),
      dbClient
        .select({
          member: schema.learningPathMember,
          fullName: schema.profile.fullname,
          avatarUrl: schema.profile.avatarUrl,
          profileEmail: schema.profile.email,
          currentCourseTitle: schema.course.title,
          currentCourseOrder: pathCoursePositionSql(),
          nextDueAt: memberNextDueAtSql()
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
        .where(and(...whereConditions))
        .orderBy(
          asc(schema.learningPathMember.roleId),
          asc(schema.learningPathMember.enrolledAt),
          asc(schema.learningPathMember.id)
        )
        .limit(limit)
        .offset((page - 1) * limit)
    ]);

    const total = Number(totalRows[0]?.count ?? 0);
    const totalPages = Math.ceil(total / limit);
    const enrolledTotal = Number(enrolledRows[0]?.count ?? 0);

    return {
      data: rows.map((row) => ({
        ...row.member,
        fullName: row.fullName,
        avatarUrl: row.avatarUrl,
        profileEmail: row.profileEmail ?? null,
        currentCourseTitle: row.currentCourseTitle,
        currentCourseOrder: row.currentCourseOrder,
        nextDueAt: row.nextDueAt
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages
      },
      enrolledTotal
    };
  } catch (error) {
    console.error('listLearningPathMembers error:', error);
    throw new Error(
      `Failed to list members for learning path "${learningPathId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Returns a member with profile/current-course details plus per-course progress
 * rows in path order. Powers the member detail view. Looked up by profile id,
 * matching the course person-detail convention.
 */
export async function getPathMemberDetail(
  learningPathId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<TPathMemberDetail | null> {
  try {
    const member = await getMemberByPathAndProfile(learningPathId, profileId, dbClient);
    if (!member) return null;

    const [memberRow] = await dbClient
      .select({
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
          eq(schema.learningPathMember.id, member.id),
          eq(schema.learningPathMember.learningPathId, learningPathId),
          isNull(schema.learningPathMember.removedAt)
        )
      )
      .limit(1);

    if (!memberRow) return null;

    const courseRows = await dbClient
      .select({
        learningPathCourseId: schema.learningPathCourse.id,
        courseId: schema.learningPathCourse.courseId,
        title: schema.course.title,
        order: sql<number>`${pathCoursePositionSql()}`,
        status: schema.learningPathMemberCourse.status,
        progressPercent: schema.learningPathMemberCourse.progressPercent,
        lessonsCompleted: schema.learningPathMemberCourse.lessonsCompleted,
        lessonsTotal: schema.learningPathMemberCourse.lessonsTotal,
        exercisesCompleted: schema.learningPathMemberCourse.exercisesCompleted,
        exercisesTotal: schema.learningPathMemberCourse.exercisesTotal,
        startedAt: schema.learningPathMemberCourse.startedAt,
        completedAt: schema.learningPathMemberCourse.completedAt,
        updatedAt: schema.learningPathMemberCourse.updatedAt,
        dueAt: schema.learningPathMemberCourse.dueAt,
        unlockedAt: schema.learningPathMemberCourse.unlockedAt
      })
      .from(schema.learningPathMemberCourse)
      .innerJoin(
        schema.learningPathCourse,
        eq(schema.learningPathMemberCourse.learningPathCourseId, schema.learningPathCourse.id)
      )
      .innerJoin(schema.course, eq(schema.learningPathCourse.courseId, schema.course.id))
      .where(
        and(
          eq(schema.learningPathMemberCourse.learningPathMemberId, member.id),
          eq(schema.learningPathCourse.learningPathId, learningPathId),
          pathCourseIsActiveSql()
        )
      )
      .orderBy(schema.learningPathCourse.order);

    return {
      member: {
        ...member,
        fullName: memberRow.fullName,
        avatarUrl: memberRow.avatarUrl,
        profileEmail: memberRow.profileEmail ?? null,
        currentCourseTitle: memberRow.currentCourseTitle,
        currentCourseOrder: memberRow.currentCourseOrder
      },
      courses: courseRows.map((row) => ({
        ...row,
        progressPercent: Number(row.progressPercent ?? 0),
        lessonsCompleted: Number(row.lessonsCompleted ?? 0),
        lessonsTotal: Number(row.lessonsTotal ?? 0),
        exercisesCompleted: Number(row.exercisesCompleted ?? 0),
        exercisesTotal: Number(row.exercisesTotal ?? 0)
      }))
    };
  } catch (error) {
    console.error('getPathMemberDetail error:', error);
    throw new Error(
      `Failed to get member detail for profile "${profileId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Soft-removes a member from a learning path by setting removedAt and revokes every live source
 * they had. Preserves per-course cache and issued certificates.
 */
export async function removeMember(memberId: string, dbClient: DbOrTxClient = db): Promise<TLearningPathMember | null> {
  try {
    const nowIso = new Date().toISOString();
    const [removed] = await dbClient
      .update(schema.learningPathMember)
      .set({ removedAt: nowIso })
      .where(eq(schema.learningPathMember.id, memberId))
      .returning();

    await dbClient
      .update(schema.learningPathMemberSource)
      .set({ revokedAt: nowIso })
      .where(
        and(
          eq(schema.learningPathMemberSource.learningPathMemberId, memberId),
          isNull(schema.learningPathMemberSource.revokedAt)
        )
      );

    return removed || null;
  } catch (error) {
    console.error('removeMember error:', error);
    throw new Error(
      `Failed to remove member "${memberId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Updates an active member's role in a learning path. Scoped to the path when
 * `learningPathId` is given; with `expectedRoleId` it only updates while the
 * stored role still matches (returns null otherwise).
 */
export async function updateMemberRole(
  memberId: string,
  roleId: number,
  dbClient: DbOrTxClient = db,
  learningPathId?: string,
  expectedRoleId?: number
): Promise<TLearningPathMember | null> {
  try {
    const conditions = [eq(schema.learningPathMember.id, memberId), isNull(schema.learningPathMember.removedAt)];

    if (learningPathId) {
      conditions.push(eq(schema.learningPathMember.learningPathId, learningPathId));
    }

    // Compare-and-set: a concurrent role change makes this a no-op instead of
    // letting the caller apply grants decided from a stale role.
    if (expectedRoleId !== undefined) {
      conditions.push(eq(schema.learningPathMember.roleId, expectedRoleId));
    }

    const [updated] = await dbClient
      .update(schema.learningPathMember)
      .set({ roleId })
      .where(and(...conditions))
      .returning();

    return updated || null;
  } catch (error) {
    console.error('updateMemberRole error:', error);
    throw new Error(
      `Failed to update role for member "${memberId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Updates a member's progress cache and status.
 */
type TMemberProgressUpdate = Pick<
  TLearningPathMember,
  | 'status'
  | 'progressPercent'
  | 'completedCourseCount'
  | 'currentCourseId'
  | 'startedAt'
  | 'completedAt'
  | 'lastActivityAt'
>;

/**
 * Patches a member's progress cache (status, percents, current course, activity). A completed
 * member stays completed: on a row whose status is COMPLETED, `status` and `completedAt` are kept
 * and `progressPercent` is 100, whatever the caller passes.
 */
export async function updateMemberProgress(
  memberId: string,
  data: Partial<TMemberProgressUpdate>,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathMember | null> {
  const isCompleted = sql`${schema.learningPathMember.status} = 'COMPLETED'`;
  const { status, completedAt, progressPercent, ...cacheFields } = data;
  const progressPercentUpdate =
    progressPercent === undefined
      ? {}
      : { progressPercent: sql`CASE WHEN ${isCompleted} THEN 100 ELSE ${progressPercent}::integer END` };
  const statusUpdate =
    status === undefined
      ? {}
      : {
          status: sql`CASE WHEN ${isCompleted} THEN ${schema.learningPathMember.status} ELSE ${status}::"LEARNING_PATH_MEMBER_STATUS" END`
        };
  const completedAtUpdate =
    completedAt === undefined
      ? {}
      : {
          completedAt: sql`CASE WHEN ${isCompleted} THEN ${schema.learningPathMember.completedAt} ELSE ${completedAt}::timestamptz END`
        };

  try {
    const [updated] = await dbClient
      .update(schema.learningPathMember)
      .set({ ...cacheFields, ...progressPercentUpdate, ...statusUpdate, ...completedAtUpdate })
      .where(eq(schema.learningPathMember.id, memberId))
      .returning();

    return updated || null;
  } catch (error) {
    console.error('updateMemberProgress error:', error);
    throw new Error(
      `Failed to update member progress for member "${memberId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Locks an organization's path memberships until the transaction ends, so audience deletion and
 * enrollment cannot interleave new or reactivated members between the deletion's lock scans.
 * Acquired before any per-member lock; released at commit.
 */
export async function lockOrgLearningPathMembers(organizationId: string, dbClient: DbOrTxClient): Promise<void> {
  try {
    await dbClient.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`learning-path-org-members:${organizationId}`}))`
    );
  } catch (error) {
    console.error('lockOrgLearningPathMembers error:', error);
    throw new Error(
      `Failed to lock organization learning path members: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Locks a member row until the transaction ends, so progress syncs of one member run one at a time.
 * Returns the row as committed by any sync that held the lock before, or null if the member was removed.
 */
export async function lockLearningPathMemberSources(
  learningPathId: string,
  profileId: string,
  dbClient: DbOrTxClient
): Promise<void> {
  try {
    await dbClient.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`learning-path-member:${learningPathId}:${profileId}`}))`
    );
  } catch (error) {
    console.error('lockLearningPathMemberSources error:', error);
    throw new Error(`Failed to lock learning path member: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function lockMemberForProgressSync(
  memberId: string,
  dbClient: DbOrTxClient
): Promise<TLearningPathMember | null> {
  try {
    const [member] = await dbClient
      .select()
      .from(schema.learningPathMember)
      .where(and(eq(schema.learningPathMember.id, memberId), isNull(schema.learningPathMember.removedAt)))
      .for('update');

    return member || null;
  } catch (error) {
    console.error('lockMemberForProgressSync error:', error);
    throw new Error(
      `Failed to lock member "${memberId}" for progress sync: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export interface TMemberCompletionFields {
  completedAt: string;
  completedCourseCount: number;
  currentCourseId: string | null;
  lastActivityAt?: string;
}

/**
 * Marks a member COMPLETED at 100%, unless the row already records a completion. Keeps an existing
 * `completedAt`. Returns true only when this call made the transition, so of two overlapping syncs
 * exactly one sees its completion as the first.
 */
export async function markMemberCompleted(
  memberId: string,
  fields: TMemberCompletionFields,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  const { completedAt, ...progressFields } = fields;
  const completedAtUpdate = sql`COALESCE(${schema.learningPathMember.completedAt}, ${completedAt}::timestamptz)`;
  const isNotRecordedComplete = or(
    ne(schema.learningPathMember.status, 'COMPLETED'),
    isNull(schema.learningPathMember.completedAt)
  );

  try {
    const updated = await dbClient
      .update(schema.learningPathMember)
      .set({ ...progressFields, status: 'COMPLETED', progressPercent: 100, completedAt: completedAtUpdate })
      .where(and(eq(schema.learningPathMember.id, memberId), isNotRecordedComplete))
      .returning({ id: schema.learningPathMember.id });

    return updated.length > 0;
  } catch (error) {
    console.error('markMemberCompleted error:', error);
    throw new Error(
      `Failed to mark member "${memberId}" completed: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Initializes the member course progress cache rows on enrollment.
 * The first course is NOT_STARTED; subsequent courses are LOCKED under sequential unlock.
 */
export async function initializeMemberCourseProgress(
  memberId: string,
  pathCourseItems: { id: string; order: number }[],
  sequentialUnlock: boolean,
  dbClient: DbOrTxClient = db
): Promise<void> {
  if (pathCourseItems.length === 0) return;

  try {
    const nowIso = new Date().toISOString();
    const sorted = [...pathCourseItems].sort((a, b) => a.order - b.order);

    const values = sorted.map((course, index) => {
      const isFirst = index === 0;
      const isUnlocked = !sequentialUnlock || isFirst;

      return {
        learningPathMemberId: memberId,
        learningPathCourseId: course.id,
        status: (isUnlocked ? 'NOT_STARTED' : 'LOCKED') as 'NOT_STARTED' | 'LOCKED',
        unlockedAt: isUnlocked ? nowIso : null,
        progressPercent: 0,
        lessonsCompleted: 0,
        exercisesCompleted: 0
      };
    });

    await dbClient.insert(schema.learningPathMemberCourse).values(values).onConflictDoNothing();
  } catch (error) {
    console.error('initializeMemberCourseProgress error:', error);
    throw new Error(
      `Failed to initialize member course progress for member "${memberId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}
/**
 * Backfills progress cache rows for existing members when a new course is added
 * to a learning path. Inserts NOT_STARTED rows (LOCKED when sequential unlock is
 * enabled) and leaves any existing rows untouched via onConflictDoNothing.
 */
export async function backfillMemberCourseProgressForAddedCourse(
  memberIds: string[],
  learningPathCourseId: string,
  sequentialUnlock: boolean,
  dbClient: DbOrTxClient = db
): Promise<void> {
  if (memberIds.length === 0) return;

  try {
    const nowIso = new Date().toISOString();
    const values = memberIds.map((memberId) => ({
      learningPathMemberId: memberId,
      learningPathCourseId,
      status: (sequentialUnlock ? 'LOCKED' : 'NOT_STARTED') as 'LOCKED' | 'NOT_STARTED',
      unlockedAt: sequentialUnlock ? null : nowIso,
      progressPercent: 0,
      lessonsCompleted: 0,
      exercisesCompleted: 0
    }));

    await dbClient.insert(schema.learningPathMemberCourse).values(values).onConflictDoNothing();
  } catch (error) {
    console.error('backfillMemberCourseProgressForAddedCourse error:', error);
    throw new Error(
      `Failed to backfill member course progress: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Returns progress cache records for all courses in a learning path for a member.
 */
export async function getMemberCourseProgress(
  memberId: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathMemberCourse[]> {
  try {
    return await dbClient
      .select()
      .from(schema.learningPathMemberCourse)
      .where(eq(schema.learningPathMemberCourse.learningPathMemberId, memberId));
  } catch (error) {
    console.error('getMemberCourseProgress error:', error);
    throw new Error(
      `Failed to get member course progress for member "${memberId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Returns progress cache record for a specific course in a learning path for a member.
 */
export async function getSingleMemberCourseProgress(
  memberId: string,
  learningPathCourseId: string,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathMemberCourse | null> {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.learningPathMemberCourse)
      .where(
        and(
          eq(schema.learningPathMemberCourse.learningPathMemberId, memberId),
          eq(schema.learningPathMemberCourse.learningPathCourseId, learningPathCourseId)
        )
      )
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getSingleMemberCourseProgress error:', error);
    throw new Error(
      `Failed to get member course progress: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Upserts a member's course progress cache entry in learning_path_member_course.
 * Creates the row if it does not exist yet, or updates existing fields.
 */
export async function upsertMemberCourseProgress(
  memberId: string,
  learningPathCourseId: string,
  data: Partial<Omit<TLearningPathMemberCourse, 'id' | 'learningPathMemberId' | 'learningPathCourseId'>>,
  dbClient: DbOrTxClient = db
): Promise<TLearningPathMemberCourse> {
  try {
    const nowIso = new Date().toISOString();
    const insertPayload: TNewLearningPathMemberCourse = {
      learningPathMemberId: memberId,
      learningPathCourseId,
      status: data.status ?? 'NOT_STARTED',
      progressPercent: data.progressPercent ?? 0,
      lessonsCompleted: data.lessonsCompleted ?? 0,
      lessonsTotal: data.lessonsTotal ?? 0,
      exercisesCompleted: data.exercisesCompleted ?? 0,
      exercisesTotal: data.exercisesTotal ?? 0,
      unlockedAt: data.unlockedAt ?? (data.status === 'LOCKED' ? null : nowIso),
      startedAt: data.startedAt ?? null,
      completedAt: data.completedAt ?? null,
      openedAt: data.openedAt ?? null,
      dueAt: data.dueAt ?? null,
      lastReminderKind: data.lastReminderKind ?? null,
      lastReminderSentAt: data.lastReminderSentAt ?? null,
      overdueReminderCount: data.overdueReminderCount ?? 0,
      updatedAt: nowIso
    };

    const [row] = await dbClient
      .insert(schema.learningPathMemberCourse)
      .values(insertPayload)
      .onConflictDoUpdate({
        target: [
          schema.learningPathMemberCourse.learningPathMemberId,
          schema.learningPathMemberCourse.learningPathCourseId
        ],
        set: {
          ...data,
          updatedAt: nowIso
        }
      })
      .returning();

    return row;
  } catch (error) {
    console.error('upsertMemberCourseProgress error:', error);
    throw new Error(
      `Failed to upsert member course progress: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Stamps the first time a member opened a path course; later opens keep the first time. Returns
 * whether this call stamped it.
 */
export async function markMemberCourseOpened(
  memberId: string,
  learningPathCourseId: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  try {
    const nowIso = new Date().toISOString();
    const rows = await dbClient
      .insert(schema.learningPathMemberCourse)
      .values({ learningPathMemberId: memberId, learningPathCourseId, openedAt: nowIso, updatedAt: nowIso })
      .onConflictDoUpdate({
        target: [
          schema.learningPathMemberCourse.learningPathMemberId,
          schema.learningPathMemberCourse.learningPathCourseId
        ],
        set: { openedAt: nowIso, updatedAt: nowIso },
        setWhere: isNull(schema.learningPathMemberCourse.openedAt)
      })
      .returning({ id: schema.learningPathMemberCourse.id });

    return rows.length > 0;
  } catch (error) {
    console.error('markMemberCourseOpened error:', error);
    throw new Error(`Failed to mark member course opened: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export interface TProgressReconcileMember {
  learningPathId: string;
  profileId: string;
}

/**
 * Unfinished students of published paths whose learning-path progress cache may have drifted
 * without an event: those active or enrolled since `activeSinceIso`, and every
 * unfinished student of a path whose courses changed since
 * `contentChangedSinceIso`: a course edited or deleted (deleting one can
 * complete the path), or a lesson or exercise in an active course created or
 * edited. Completed members are left alone so
 * a later content edit never takes a finished path away.
 */
export async function listMembersForProgressReconcile(
  { activeSinceIso, contentChangedSinceIso }: { activeSinceIso: string; contentChangedSinceIso: string },
  dbClient: DbOrTxClient = db
): Promise<TProgressReconcileMember[]> {
  try {
    const rows = await dbClient.execute<{ learning_path_id: string; profile_id: string }>(sql`
      SELECT lpm.learning_path_id, lpm.profile_id
      FROM ${schema.learningPathMember} lpm
      JOIN ${schema.learningPath} lp ON lp.id = lpm.learning_path_id AND lp.status = 'ACTIVE' AND lp.is_published
      WHERE lpm.removed_at IS NULL
        AND lpm.role_id = ${ROLE.STUDENT}
        AND lpm.status <> 'COMPLETED'
        AND (
          lpm.last_activity_at >= ${activeSinceIso}
          OR lpm.enrolled_at >= ${activeSinceIso}
          OR EXISTS (
            SELECT 1
            FROM ${schema.learningPathCourse} lpc
            JOIN ${schema.course} c ON c.id = lpc.course_id
            WHERE lpc.learning_path_id = lpm.learning_path_id
              AND lpc.removed_at IS NULL
              AND (
                c.updated_at >= ${contentChangedSinceIso}
                OR (
                  ${pathCourseIsActiveSql({ link: sql`lpc`, course: sql`c` })}
                  AND (
                    EXISTS (
                      SELECT 1 FROM ${schema.lesson} l
                      WHERE l.course_id = lpc.course_id
                        AND GREATEST(l.created_at, l.updated_at) >= ${contentChangedSinceIso}
                    )
                    OR EXISTS (
                      SELECT 1 FROM ${schema.exercise} ex
                      WHERE ex.course_id = lpc.course_id
                        AND GREATEST(ex.created_at, ex.updated_at) >= ${contentChangedSinceIso}
                    )
                  )
                )
              )
          )
        )
    `);

    return rows.map((row) => ({ learningPathId: row.learning_path_id, profileId: row.profile_id }));
  } catch (error) {
    console.error('listMembersForProgressReconcile error:', error);
    throw new Error(
      `Failed to list members for progress reconcile: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

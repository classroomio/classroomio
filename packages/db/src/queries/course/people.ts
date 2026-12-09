import * as schema from '@db/schema';
import { latestGrantSourceColumns, sourceCondition, type CoursePeopleSourceFilter } from './people-source';

import { TGroupmember, TNewGroupmember } from '@db/types';
import { and, asc, count, desc, eq, ilike, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';

import { ROLE } from '@cio/utils/constants';
import {
  COURSE_PEOPLE_WINDOW_DAYS,
  type TCoursePeopleActivityWindow,
  type TCoursePeopleEnrolledWindow,
  type TCoursePeopleMembership,
  type TCoursePeopleProgress,
  type TCoursePeopleSortBy,
  type TCoursePeopleSortOrder
} from '@cio/utils/validation/course';
import { db, type DbOrTxClient } from '@db/drizzle';
import { addGroupMembers } from '@db/queries/group/group';
import { isActivityCompletedSql, isExerciseCompletedSql } from '@db/queries/course/progression';
import { deleteStudentCourseProgress, type ResetStudentCourseProgressHooks } from '@db/queries/course/reset-progress';
import { courseMembershipSql, courseOwnsGroupSql, progressOfEnrollmentSql } from '@db/queries/cohort/cohort-course';

export type CourseMemberWithProfile = TGroupmember & {
  profile: {
    id: string;
    fullname: string | null;
    username: string | null;
    avatarUrl: string | null;
    email: string | null;
  } | null;
  /** Latest non-revoked grant source for this membership, if the grant ledger has one. */
  enrollmentSource: string | null;
  /** Learning path publicId when the latest grant came from one, for team deep-links. */
  enrollmentSourcePathPublicId: string | null;
  /** Cohort id when the latest grant came from one, for team deep-links. */
  enrollmentSourceCohortId: string | null;
};

export interface PaginatedCourseMembersOptions {
  page: number;
  limit: number;
  source?: CoursePeopleSourceFilter;
  search?: string;
  email?: string;
  roleId?: number;
  certificateEarned?: boolean;
  sortBy?: TCoursePeopleSortBy;
  sortOrder?: TCoursePeopleSortOrder;
  progress?: TCoursePeopleProgress;
  membership?: TCoursePeopleMembership;
  enrolledWithin?: TCoursePeopleEnrolledWindow;
  lastLoginBefore?: TCoursePeopleActivityWindow;
  /** Enrollment groups to list; all of the course's groups when omitted. */
  groupIds?: string[];
}

export type PaginatedCourseMember = CourseMemberWithProfile & {
  progressPercent: number;
  progressBucket: TCoursePeopleProgress | null;
  lastLoginAt: string | null;
  enrolledAt: string | null;
};

export interface PaginatedCourseMembersResult {
  items: PaginatedCourseMember[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

function mapCourseMemberRows(
  rows: Array<{
    member: TGroupmember;
    profile: CourseMemberWithProfile['profile'];
    enrollmentSource: string | null;
    enrollmentSourcePathPublicId: string | null;
    enrollmentSourceCohortId: string | null;
  }>
): CourseMemberWithProfile[] {
  return rows.map((row) => ({
    ...row.member,
    profile: row.profile || null,
    enrollmentSource: row.enrollmentSource,
    enrollmentSourcePathPublicId: row.enrollmentSourcePathPublicId,
    enrollmentSourceCohortId: row.enrollmentSourceCohortId
  }));
}

/**
 * Gets all course members (people) for a course
 * Returns members with their profile information
 * @param courseId Course ID
 * @returns Array of course members with profile data
 */
export async function getCourseMembers(courseId: string, groupIds?: string[]): Promise<CourseMemberWithProfile[]> {
  try {
    const result = await db
      .select({
        member: schema.groupmember,
        profile: {
          id: schema.profile.id,
          fullname: schema.profile.fullname,
          username: schema.profile.username,
          avatarUrl: schema.profile.avatarUrl,
          email: schema.profile.email
        },
        ...latestGrantSourceColumns(courseId)
      })
      .from(schema.groupmember)
      .innerJoin(schema.course, courseMembershipSql(schema.groupmember, groupIds))
      .leftJoin(schema.profile, eq(schema.groupmember.profileId, schema.profile.id))
      .where(eq(schema.course.id, courseId));

    return mapCourseMemberRows(result);
  } catch (error) {
    console.error('getCourseMembers error:', error);
    throw new Error(`Failed to get course members: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Course work is its lessons, its exercises and its activities, matching `calcCourseProgress`.
 * An exercise belongs to the course directly or through its lesson, and an
 * exercise submission is keyed by groupmember rather than profile.
 */
function progressSummaryLateral(courseId: string): SQL {
  const totalItems = sql<number>`(
    (SELECT COUNT(*) FROM lesson l WHERE l.course_id = ${courseId} AND l.completion_policy != 'none') +
    (
      SELECT COUNT(*)
      FROM exercise ex
      LEFT JOIN lesson el ON el.id = ex.lesson_id
      WHERE (ex.course_id = ${courseId} OR el.course_id = ${courseId})
        AND ex.completion_policy != 'none'
    ) +
    (SELECT COUNT(*) FROM course_activity ca WHERE ca.course_id = ${courseId})
  )::int`;

  const completedItems = sql<number>`(
    (
      SELECT COUNT(*)
      FROM lesson l
      JOIN lesson_completion lc
        ON lc.lesson_id = l.id
       AND ${progressOfEnrollmentSql('lc', schema.groupmember)}
       AND lc.is_complete = true
      WHERE l.course_id = ${courseId} AND l.completion_policy != 'none'
    ) +
    (
      SELECT COUNT(*)
      FROM exercise ex
      LEFT JOIN lesson el ON el.id = ex.lesson_id
      WHERE (ex.course_id = ${courseId} OR el.course_id = ${courseId})
        AND ex.completion_policy != 'none'
        AND ${isExerciseCompletedSql('ex', { groupMemberId: sql`${schema.groupmember.id}` })}
    ) +
    (
      SELECT COUNT(*)
      FROM course_activity ca
      WHERE ca.course_id = ${courseId}
        AND ${isActivityCompletedSql('ca', sql`${schema.groupmember.profileId}`)}
    )
  )::int`;

  return sql`(SELECT ${totalItems} AS total_items, ${completedItems} AS completed_items) progress`;
}

/** Only students with an account accumulate progress; everyone else is untracked. */
const isTrackableStudentSql = sql<boolean>`(${schema.groupmember.roleId} = ${ROLE.STUDENT}
  AND ${schema.groupmember.profileId} IS NOT NULL)`;

function progressExpressions(): { bucket: SQL; percent: SQL; rank: SQL } {
  const totalItems = sql<number>`COALESCE(progress.total_items, 0)`;
  const completedItems = sql<number>`COALESCE(progress.completed_items, 0)`;
  const percent = sql<number>`CASE
    WHEN (${totalItems}) = 0 THEN 0
    ELSE ROUND((${completedItems})::numeric / NULLIF(${totalItems}, 0) * 100)
  END`;

  const bucket = sql<string>`CASE
    WHEN NOT ${isTrackableStudentSql} THEN NULL
    WHEN ${schema.groupmember.certificateEarnedAt} IS NOT NULL OR (${percent}) >= 100 THEN 'completed'
    WHEN (${percent}) = 0 THEN 'not_started'
    ELSE 'in_progress'
  END`;

  return {
    bucket,
    percent,
    rank: sql<number>`CASE ${bucket}
      WHEN 'completed' THEN 2
      WHEN 'in_progress' THEN 1
      WHEN 'not_started' THEN 0
      ELSE NULL
    END`
  };
}

/** Login events in the course's organization; `session.updated_at` is global and pruned on expiry. */
const lastLoginAtSql = sql<string | null>`(
  SELECT MAX(le.logged_in_at)
  FROM analytics_login_events le
  JOIN ${schema.group} login_group ON login_group.id = ${schema.groupmember.groupId}
  WHERE le.user_id = ${schema.groupmember.profileId}
    AND le.organization_id = login_group.organization_id
)`;

function stalenessCondition(window: TCoursePeopleActivityWindow): SQL {
  if (window === 'never') {
    return sql`${lastLoginAtSql} IS NULL`;
  }

  const cutoff = sql`now() - make_interval(days => ${COURSE_PEOPLE_WINDOW_DAYS[window]})`;

  return sql`(${lastLoginAtSql} IS NULL OR ${lastLoginAtSql} < ${cutoff})`;
}

function buildPeopleOrderBy(sortBy: TCoursePeopleSortBy, sortOrder: TCoursePeopleSortOrder): SQL[] {
  const { rank, percent } = progressExpressions();
  const ascending = sortOrder === 'asc';

  const sortColumn =
    sortBy === 'name'
      ? sql<string>`COALESCE(NULLIF(${schema.profile.fullname}, ''), ${schema.profile.email}, ${schema.groupmember.email})`
      : sortBy === 'progress'
        ? percent
        : sortBy === 'lastLogin'
          ? lastLoginAtSql
          : sortBy === 'enrolledAt'
            ? sql`${schema.groupmember.createdAt}`
            : sortBy === 'certificate'
              ? sql`${schema.groupmember.certificateEarnedAt}`
              : sql`${schema.groupmember.roleId}`;

  const ordered = ascending ? asc(sortColumn) : desc(sortColumn);
  const tiebreaker = desc(schema.groupmember.id);
  const sortsOnNullable = sortBy === 'lastLogin' || sortBy === 'certificate';

  if (!sortsOnNullable) {
    return [ordered, tiebreaker];
  }

  return [desc(sql`${sortColumn} IS NOT NULL`), ordered, tiebreaker];
}

/**
 * Gets one filtered, sorted page of course members with profile data.
 */
export async function getPaginatedCourseMembers(
  courseId: string,
  options: PaginatedCourseMembersOptions
): Promise<PaginatedCourseMembersResult> {
  const { page, limit, search, email, roleId, source, certificateEarned, sortBy, sortOrder } = options;
  const progress = sortBy ?? 'role';
  const { bucket, percent } = progressExpressions();

  try {
    const conditions: SQL[] = [eq(schema.course.id, courseId)];

    if (source) {
      conditions.push(sourceCondition(courseId, source));
    }

    if (roleId) {
      conditions.push(eq(schema.groupmember.roleId, roleId));
    }

    if (certificateEarned !== undefined) {
      conditions.push(
        certificateEarned
          ? isNotNull(schema.groupmember.certificateEarnedAt)
          : isNull(schema.groupmember.certificateEarnedAt)
      );
    }

    if (options.membership === 'invited') {
      conditions.push(isNull(schema.groupmember.profileId));
    }

    if (options.membership === 'joined') {
      conditions.push(isNotNull(schema.groupmember.profileId));
    }

    if (options.progress) {
      conditions.push(sql`${bucket} = ${options.progress}`);
    }

    if (options.enrolledWithin) {
      const cutoff = sql`now() - make_interval(days => ${COURSE_PEOPLE_WINDOW_DAYS[options.enrolledWithin]})`;
      conditions.push(sql`${schema.groupmember.createdAt} >= ${cutoff}`);
    }

    if (options.lastLoginBefore) {
      conditions.push(stalenessCondition(options.lastLoginBefore));
    }

    if (search) {
      const searchPattern = `%${search}%`;
      const searchCondition = or(
        ilike(schema.profile.fullname, searchPattern),
        ilike(schema.profile.email, searchPattern),
        ilike(schema.groupmember.email, searchPattern)
      );

      if (searchCondition) {
        conditions.push(searchCondition);
      }
    }

    if (email) {
      const normalizedEmail = email.trim().toLowerCase();

      conditions.push(
        or(
          eq(sql`lower(${schema.groupmember.email})`, normalizedEmail),
          eq(sql`lower(${schema.profile.email})`, normalizedEmail)
        )!
      );
    }

    const whereClause = and(...conditions)!;
    const lateral = progressSummaryLateral(courseId);
    const countNeedsProgress = Boolean(options.progress) || progress === 'progress';

    const countQuery = db
      .select({ count: count(schema.groupmember.id) })
      .from(schema.groupmember)
      .innerJoin(schema.course, courseMembershipSql(schema.groupmember, options.groupIds))
      .leftJoin(schema.profile, eq(schema.groupmember.profileId, schema.profile.id))
      .$dynamic();

    if (countNeedsProgress) {
      countQuery.leftJoinLateral(lateral, sql`true`);
    }

    const [countRow] = await countQuery.where(whereClause);
    const total = Number(countRow?.count ?? 0);

    const rows = await db
      .select({
        ...latestGrantSourceColumns(courseId),
        member: schema.groupmember,
        profile: {
          id: schema.profile.id,
          fullname: schema.profile.fullname,
          username: schema.profile.username,
          avatarUrl: schema.profile.avatarUrl,
          email: schema.profile.email
        },
        progressPercent: percent,
        progressBucket: bucket,
        lastLoginAt: lastLoginAtSql,
        enrolledAt: schema.groupmember.createdAt
      })
      .from(schema.groupmember)
      .innerJoin(schema.course, courseMembershipSql(schema.groupmember, options.groupIds))
      .leftJoin(schema.profile, eq(schema.groupmember.profileId, schema.profile.id))
      .leftJoinLateral(lateral, sql`true`)
      .where(whereClause)
      .orderBy(...buildPeopleOrderBy(progress, sortOrder ?? 'asc'))
      .limit(limit)
      .offset((page - 1) * limit);

    return {
      items: rows.map((row) => ({
        ...row.member,
        profile: row.profile || null,
        enrollmentSource: row.enrollmentSource,
        enrollmentSourcePathPublicId: row.enrollmentSourcePathPublicId,
        enrollmentSourceCohortId: row.enrollmentSourceCohortId,
        progressPercent: Number(row.progressPercent ?? 0),
        progressBucket: (row.progressBucket as TCoursePeopleProgress | null) ?? null,
        lastLoginAt: row.lastLoginAt ?? null,
        enrolledAt: row.enrolledAt ?? null
      })),
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit)
    };
  } catch (error) {
    console.error('getPaginatedCourseMembers error:', error);
    throw new Error(
      `Failed to get paginated course members: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Gets a course member by ID
 * @param courseId Course ID
 * @param memberId Member ID
 * @returns Course member with profile data or null if not found
 */
export async function getCourseMember(
  courseId: string,
  memberId: string,
  dbClient: DbOrTxClient = db
): Promise<CourseMemberWithProfile | null> {
  try {
    const result = await dbClient
      .select({
        member: schema.groupmember,
        profile: {
          id: schema.profile.id,
          fullname: schema.profile.fullname,
          username: schema.profile.username,
          avatarUrl: schema.profile.avatarUrl,
          email: schema.profile.email
        },
        ...latestGrantSourceColumns(courseId)
      })
      .from(schema.groupmember)
      .innerJoin(schema.course, courseOwnsGroupSql(schema.groupmember.groupId))
      .leftJoin(schema.profile, eq(schema.groupmember.profileId, schema.profile.id))
      .where(and(eq(schema.course.id, courseId), eq(schema.groupmember.id, memberId)))
      .limit(1);

    if (result.length === 0) {
      return null;
    }

    return {
      ...result[0].member,
      profile: result[0].profile || null,
      enrollmentSource: result[0].enrollmentSource,
      enrollmentSourcePathPublicId: result[0].enrollmentSourcePathPublicId,
      enrollmentSourceCohortId: result[0].enrollmentSourceCohortId
    };
  } catch (error) {
    console.error('getCourseMember error:', error);
    throw new Error(`Failed to get course member: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Gets the group ID for a course
 * @param courseId Course ID
 * @returns Group ID or null if not found
 */
export async function getCourseGroupId(courseId: string, dbClient: DbOrTxClient = db): Promise<string | null> {
  try {
    const result = await dbClient
      .select({ groupId: schema.course.groupId })
      .from(schema.course)
      .where(eq(schema.course.id, courseId))
      .limit(1);

    return result.length > 0 ? result[0].groupId : null;
  } catch (error) {
    console.error('getCourseGroupId error:', error);
    throw new Error(`Failed to get course group ID: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Gets teachers (ADMIN or TUTOR role) for a course
 * @param options.courseId Course ID (optional if groupId provided)
 * @param options.groupId Group ID (optional if courseId provided)
 * @param options.limit Optional limit (default: no limit, returns all)
 * @returns Array of teachers with profile data
 */
type TeacherProfile = {
  id: string;
  email: string | null;
  fullname: string | null;
  username: string | null;
  avatarUrl: string | null;
};

export async function getCourseTeachers(options: {
  courseId?: string;
  groupId?: string;
  limit?: number;
}): Promise<Array<TeacherProfile>> {
  const { courseId, groupId, limit } = options;

  if (!courseId && !groupId) {
    throw new Error('Either courseId or groupId must be provided');
  }

  const profileSelect = {
    id: schema.profile.id,
    email: schema.profile.email,
    fullname: schema.profile.fullname,
    username: schema.profile.username,
    avatarUrl: schema.profile.avatarUrl
  };

  const isTeacherRole = or(eq(schema.groupmember.roleId, ROLE.ADMIN), eq(schema.groupmember.roleId, ROLE.TUTOR));

  const baseQuery = db
    .selectDistinct(profileSelect)
    .from(schema.groupmember)
    .innerJoin(schema.profile, eq(schema.groupmember.profileId, schema.profile.id));

  const query = courseId
    ? baseQuery
        .innerJoin(schema.course, courseOwnsGroupSql(schema.groupmember.groupId))
        .where(and(eq(schema.course.id, courseId), isTeacherRole))
    : baseQuery.where(and(eq(schema.groupmember.groupId, groupId!), isTeacherRole));

  const result = await (limit ? query.limit(limit) : query);

  return result;
}

/**
 * Adds many members to one of the course's enrollment groups (the Direct group unless `targetGroupId` names a cohort
 * link's group), all or none: one duplicate fails the whole call with the unique violation as its cause.
 */
export async function addCourseMembers(
  courseId: string,
  members: Array<{ profileId?: string; roleId: number; email?: string }>,
  dbClient: DbOrTxClient = db,
  targetGroupId?: string
): Promise<TGroupmember[]> {
  try {
    const groupId = targetGroupId ?? (await getCourseGroupId(courseId, dbClient));
    if (!groupId) {
      throw new Error('Course group not found');
    }

    const rows = members.map((member) => ({
      groupId,
      profileId: member.profileId,
      roleId: member.roleId,
      email: member.email
    }));

    return await (dbClient === db
      ? db.transaction((tx) => addGroupMembers(rows, tx))
      : addGroupMembers(rows, dbClient));
  } catch (error) {
    console.error('addCourseMembers error:', error);
    const message = `Failed to add course members: ${error instanceof Error ? error.message : 'Unknown error'}`;
    throw Object.assign(new Error(message), { cause: error });
  }
}

/**
 * Updates a course member
 * @param courseId Course ID
 * @param memberId Member ID
 * @param data Partial member data to update
 * @param dbClient Optional transaction client
 * @param expectedRoleId When set, only updates while the stored role still matches
 * @returns Updated member, or null when missing or the role no longer matches
 */
export async function updateCourseMember(
  courseId: string,
  memberId: string,
  data: Partial<TGroupmember>,
  dbClient: DbOrTxClient = db,
  expectedRoleId?: number
): Promise<TGroupmember | null> {
  try {
    // Verify member belongs to course
    const member = await getCourseMember(courseId, memberId, dbClient);
    if (!member) {
      return null;
    }

    // Compare-and-set on the role when the caller decided grants from it.
    const conditions = [eq(schema.groupmember.id, memberId), eq(schema.groupmember.groupId, member.groupId)];

    if (expectedRoleId !== undefined) {
      conditions.push(eq(schema.groupmember.roleId, expectedRoleId));
    }

    const [updated] = await dbClient
      .update(schema.groupmember)
      .set(data)
      .where(and(...conditions))
      .returning();

    return updated || null;
  } catch (error) {
    console.error('updateCourseMember error:', error);
    const message = `Failed to update course member: ${error instanceof Error ? error.message : 'Unknown error'}`;
    throw Object.assign(new Error(message), { cause: error });
  }
}

/**
 * Deletes a course member and, for students, the course data they own
 * @param courseId Course ID
 * @param memberId Member ID
 * @returns Deleted member or null if not found
 */
export async function deleteCourseMember(
  courseId: string,
  memberId: string,
  dbClient: DbOrTxClient = db,
  hooks: ResetStudentCourseProgressHooks = {}
): Promise<TGroupmember | null> {
  try {
    // Verify member belongs to course
    const member = await getCourseMember(courseId, memberId, dbClient);
    if (!member) {
      return null;
    }

    return await dbClient.transaction(async (tx) => {
      if (member.roleId === ROLE.STUDENT && member.profileId) {
        await deleteStudentCourseProgress(
          tx,
          { courseId, groupMemberId: memberId, profileId: member.profileId },
          hooks
        );
      }

      await tx.delete(schema.questionAnswer).where(eq(schema.questionAnswer.groupMemberId, memberId));
      const [deleted] = await tx
        .delete(schema.groupmember)
        .where(and(eq(schema.groupmember.id, memberId), eq(schema.groupmember.groupId, member.groupId)))
        .returning();

      return deleted || null;
    });
  } catch (error) {
    console.error('deleteCourseMember error:', error);
    throw new Error(`Failed to delete course member: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Gets profile data by group member ID
 * @param groupMemberId Group member ID
 * @returns Profile data or null if not found
 */
export async function getProfileByGroupMemberId(groupMemberId: string): Promise<{
  id: string;
  fullname: string | null;
  username: string | null;
  avatarUrl: string | null;
  email: string | null;
} | null> {
  try {
    const result = await db
      .select({
        id: schema.profile.id,
        fullname: schema.profile.fullname,
        username: schema.profile.username,
        avatarUrl: schema.profile.avatarUrl,
        email: schema.profile.email
      })
      .from(schema.groupmember)
      .innerJoin(schema.profile, eq(schema.groupmember.profileId, schema.profile.id))
      .where(eq(schema.groupmember.id, groupMemberId))
      .limit(1);

    if (result.length === 0) {
      return null;
    }

    return result[0];
  } catch (error) {
    console.error('getProfileByGroupMemberId error:', error);
    throw new Error(
      `Failed to get profile by group member ID "${groupMemberId}": ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Sets when the learner first met the certification requirements for this course membership.
 */
export async function setMemberCertificateEarned(memberId: string, earnedAt: string): Promise<TGroupmember | null> {
  try {
    const [updated] = await db
      .update(schema.groupmember)
      .set({ certificateEarnedAt: earnedAt })
      .where(eq(schema.groupmember.id, memberId))
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('setMemberCertificateEarned error:', error);
    throw new Error(`Failed to set certificate earned: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Atomically claims the certificate for a member: only succeeds if it was not earned yet.
 * Returns true when this caller won the claim, so concurrent evaluations issue the
 * certificate (and downstream email) exactly once.
 */
export async function claimMemberCertificateEarned(memberId: string, earnedAt: string): Promise<boolean> {
  try {
    const updated = await db
      .update(schema.groupmember)
      .set({ certificateEarnedAt: earnedAt })
      .where(and(eq(schema.groupmember.id, memberId), isNull(schema.groupmember.certificateEarnedAt)))
      .returning({ id: schema.groupmember.id });
    return updated.length > 0;
  } catch (error) {
    console.error('claimMemberCertificateEarned error:', error);
    throw new Error(`Failed to claim certificate earned: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Atomically records the learner's first completion of a course membership.
 * Returns true when this caller won the claim, so first-completion side effects
 * such as `course.completed` run exactly once. Never cleared by later progress
 * changes, only by a progress reset.
 */
export async function claimMemberCompleted(memberId: string, completedAt: string): Promise<boolean> {
  try {
    const updated = await db
      .update(schema.groupmember)
      .set({ completedAt })
      .where(and(eq(schema.groupmember.id, memberId), isNull(schema.groupmember.completedAt)))
      .returning({ id: schema.groupmember.id });
    return updated.length > 0;
  } catch (error) {
    console.error('claimMemberCompleted error:', error);
    throw new Error(`Failed to claim course completion: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Memberships whose earned certificate is not reflected in
 * `groupmember.completed_at`: none recorded, or a later one recorded by an
 * evaluation that ran before the copy. A certificate is only ever earned on
 * completion, so its date is the completion date. Optionally limited to one
 * organization.
 */
function earnedCertificatesMissingCompletionSql(organizationId?: string): SQL {
  const inOrganization = organizationId
    ? sql`gm.group_id IN (SELECT g.id FROM ${schema.group} g WHERE g.organization_id = ${organizationId})`
    : sql`true`;

  return sql`
    gm.certificate_earned_at IS NOT NULL
    AND (gm.completed_at IS NULL OR gm.completed_at > gm.certificate_earned_at)
    AND ${inOrganization}
  `;
}

/**
 * Sets `completed_at` to `certificate_earned_at` wherever an earned
 * certificate is not reflected in it. Idempotent. Returns how many
 * memberships changed.
 */
export async function copyEarnedCertificatesToCompletion(
  options: { organizationId?: string } = {},
  dbClient: DbOrTxClient = db
): Promise<number> {
  try {
    const rows = await dbClient.execute<{ id: string }>(sql`
      UPDATE ${schema.groupmember} gm
      SET completed_at = gm.certificate_earned_at
      WHERE ${earnedCertificatesMissingCompletionSql(options.organizationId)}
      RETURNING gm.id
    `);

    return rows.length;
  } catch (error) {
    console.error('copyEarnedCertificatesToCompletion error:', error);
    throw new Error(
      `Failed to copy earned certificates to completion: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Records that the certification congratulations email was sent.
 */
export async function setMemberCertificationEmailSent(memberId: string, sentAt: string): Promise<TGroupmember | null> {
  try {
    const [updated] = await db
      .update(schema.groupmember)
      .set({ certificationEmailSentAt: sentAt })
      .where(eq(schema.groupmember.id, memberId))
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('setMemberCertificationEmailSent error:', error);
    throw new Error(
      `Failed to set certification email sent: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * The course membership for `email`, matched on the member's own email or their profile's, or null.
 */
export async function getCourseMemberIdByEmail(courseId: string, email: string): Promise<string | null> {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const [row] = await db
      .select({ id: schema.groupmember.id })
      .from(schema.groupmember)
      .innerJoin(schema.course, courseOwnsGroupSql(schema.groupmember.groupId))
      .leftJoin(schema.profile, eq(schema.profile.id, schema.groupmember.profileId))
      .where(
        and(
          eq(schema.course.id, courseId),
          or(
            eq(sql`lower(${schema.groupmember.email})`, normalizedEmail),
            eq(sql`lower(${schema.profile.email})`, normalizedEmail)
          )
        )
      )
      .limit(1);

    return row?.id ?? null;
  } catch (error) {
    console.error('getCourseMemberIdByEmail error:', error);
    throw new Error('Failed to look up course member');
  }
}

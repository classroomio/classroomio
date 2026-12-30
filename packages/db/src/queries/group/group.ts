import * as schema from '@db/schema';

import { TGroupmember, TNewGroup, TNewGroupmember } from '@db/types';
import { and, asc, eq, inArray, isNotNull, isNull, ne, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { ROLE } from '@cio/utils/constants';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { membershipKey } from '@cio/utils';
import { chunk } from '@cio/utils/functions/array';
import { db, type DbOrTxClient } from '@db/drizzle';
import { courseGrantIsLiveSql } from '../course/learner-access';

const GROUP_MEMBER_INSERT_CHUNK_SIZE = 500;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isMissingEmail(email: string | null | undefined): boolean {
  return !email || !normalizeEmail(email);
}

function hasUsableEmail(email: string | null | undefined): email is string {
  return !isMissingEmail(email);
}

export async function createGroup(values: TNewGroup, dbClient: DbOrTxClient = db) {
  try {
    return dbClient.insert(schema.group).values(values).returning();
  } catch (error) {
    console.error('createGroup error:', error);
    throw new Error(`Failed to create group: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export type TClaimEmailOnlyRowsOptions = {
  /**
   * What to do with an unclaimed email-only row for the same email: `true` (the default) links it to the profile,
   * so only callers that have proven the profile owns the email — a verified account, or an admin acting for it —
   * may pass it. `false` refuses the join with the same verified-email error the organization binding raises, so an
   * unproven join can neither claim the row nor create a second row for the same email.
   */
  claimEmailOnlyRows?: boolean;
};

/** Refuses joins for emails that still have an unclaimed row in the scope, exactly like the binding does. */
async function assertNoUnclaimedEmailOnlyRows(
  groupIds: string[],
  users: Array<{ profileId?: string | null; email?: string | null }>,
  dbClient: DbOrTxClient
): Promise<void> {
  const uniqueGroupIds = [...new Set(groupIds)];
  for (const user of users) {
    if (!user.profileId || !hasUsableEmail(user.email)) continue;

    const [pendingRow] = await dbClient
      .select({ id: schema.groupmember.id })
      .from(schema.groupmember)
      .where(
        and(
          inArray(schema.groupmember.groupId, uniqueGroupIds),
          isNull(schema.groupmember.profileId),
          eq(sql`lower(trim(${schema.groupmember.email}))`, normalizeEmail(user.email))
        )
      )
      .limit(1);

    if (pendingRow) {
      throw new AppError(
        'Verify your email address to accept the access waiting for it',
        ErrorCodes.EMAIL_NOT_VERIFIED,
        403,
        'email'
      );
    }
  }
}

/**
 * Adds one group member. A profile that already has a row keeps it; an email-only row for the same email is linked
 * to the profile and given the requested role, except that a student request never demotes a staff row. Pass
 * `claimEmailOnlyRows: false` when the caller has not proven the profile owns the email.
 */
export async function addGroupMember(
  values: TNewGroupmember,
  dbClient: DbOrTxClient = db,
  options: TClaimEmailOnlyRowsOptions = {}
) {
  if (!values.profileId && !values.email) {
    throw new Error('Cannot add group member without a profileId or email');
  }
  try {
    if (values.profileId) {
      const profileId = values.profileId;
      const selectExisting = () =>
        dbClient
          .select()
          .from(schema.groupmember)
          .where(and(eq(schema.groupmember.groupId, values.groupId), eq(schema.groupmember.profileId, profileId)))
          .limit(1);

      let claim: TEmailOnlyClaimResult | null = null;
      if (options.claimEmailOnlyRows === false) {
        const [current] = await selectExisting();
        if (!current && hasUsableEmail(values.email)) {
          await assertNoUnclaimedEmailOnlyRows([values.groupId], [values], dbClient);
        }
      } else if (hasUsableEmail(values.email)) {
        claim = await claimEmailOnlyGroupMembersForGroups(
          [values.groupId],
          [{ profileId, email: values.email }],
          dbClient
        );
      }

      const [existing] = await selectExisting();

      const linkedNow = Boolean(claim && claim.claimed > 0);
      const demotesStaff = values.roleId === ROLE.STUDENT && Number(existing?.roleId) !== ROLE.STUDENT;
      const changesRole = values.roleId !== undefined && Number(existing?.roleId) !== Number(values.roleId);
      if (existing && linkedNow && changesRole && !demotesStaff) {
        return dbClient
          .update(schema.groupmember)
          .set({ roleId: values.roleId })
          .where(eq(schema.groupmember.id, existing.id))
          .returning();
      }

      if (existing) {
        return [existing];
      }
    }

    return dbClient.insert(schema.groupmember).values(values).returning();
  } catch (error) {
    if (error instanceof AppError) throw error;

    console.error('addGroupMember error:', error);
    throw new Error(`Failed to add group member: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Inserts in chunks to stay under Postgres's bind-parameter limit; a row that already exists keeps the first one. */
function insertGroupMemberRows(values: TNewGroupmember[], dbClient: DbOrTxClient): Promise<TGroupmember[]> {
  return (async () => {
    const added: TGroupmember[] = [];

    for (const valuesChunk of chunk(values, GROUP_MEMBER_INSERT_CHUNK_SIZE)) {
      added.push(...(await dbClient.insert(schema.groupmember).values(valuesChunk).onConflictDoNothing().returning()));
    }

    return added;
  })();
}

export async function addGroupMembers(
  values: TNewGroupmember[],
  dbClient: DbOrTxClient = db,
  options: TClaimEmailOnlyRowsOptions = {}
) {
  if (values.length === 0) return [];

  for (const member of values) {
    if (!member.profileId && !member.email) {
      throw new Error('Cannot add group member without a profileId or email');
    }
  }

  try {
    await claimEmailOnlyRowsForPairs(values, dbClient, options);

    // Callers pre-filter existing pairs, so a duplicate still fails the whole call and batch writers stay
    // all-or-nothing inside their transaction.
    const added: TGroupmember[] = [];

    for (const valuesChunk of chunk(values, GROUP_MEMBER_INSERT_CHUNK_SIZE)) {
      added.push(...(await dbClient.insert(schema.groupmember).values(valuesChunk).returning()));
    }

    return added;
  } catch (error) {
    if (error instanceof AppError) throw error;

    console.error('addGroupMembers error:', error);
    const message = `Failed to bulk add group members: ${error instanceof Error ? error.message : 'Unknown error'}`;
    throw Object.assign(new Error(message), { cause: error });
  }
}

type TGroupMemberPair = Pick<TNewGroupmember, 'groupId' | 'profileId' | 'email'>;

/**
 * Links email-only rows for exactly the requested (group, profile) pairs, never a user's rows in another group of
 * the batch. With `claimEmailOnlyRows: false` it instead refuses any pair whose email still has an unclaimed row.
 */
async function claimEmailOnlyRowsForPairs(
  values: TGroupMemberPair[],
  dbClient: DbOrTxClient,
  options: TClaimEmailOnlyRowsOptions = {}
): Promise<void> {
  const pairs = values.filter((value) => value.profileId && !isMissingEmail(value.email));
  if (pairs.length === 0) return;

  if (options.claimEmailOnlyRows === false) {
    await assertNoUnclaimedEmailOnlyRows(
      [...new Set(pairs.map((pair) => pair.groupId))],
      pairs.map((pair) => ({ profileId: pair.profileId, email: pair.email })),
      dbClient
    );

    return;
  }

  const usersByGroup = new Map<string, Array<{ profileId: string; email?: string | null }>>();
  for (const value of values) {
    if (!value.profileId || isMissingEmail(value.email)) continue;

    const users = usersByGroup.get(value.groupId) ?? [];
    users.push({ profileId: value.profileId, email: value.email });
    usersByGroup.set(value.groupId, users);
  }

  for (const [groupId, users] of usersByGroup) {
    await claimEmailOnlyGroupMembersForGroups([groupId], users, dbClient);
  }
}

export type TEmailOnlyClaimResult = {
  claimed: number;
  removedDuplicates: number;
  /** Groups where a STUDENT row was linked. */
  claimedGroupIds: string[];
};

async function claimEmailOnlyGroupRows(
  scope: SQL,
  profileId: string,
  email: string,
  dbClient: DbOrTxClient
): Promise<TEmailOnlyClaimResult> {
  const normalizedEmail = normalizeEmail(email);
  const emailOnlyRow = and(
    scope,
    isNull(schema.groupmember.profileId),
    eq(sql`lower(trim(${schema.groupmember.email}))`, normalizedEmail)
  );

  const removed = await dbClient
    .delete(schema.groupmember)
    .where(
      and(
        emailOnlyRow,
        or(
          sql`exists (select 1 from ${schema.groupmember} as kept where kept.group_id = ${schema.groupmember.groupId} and kept.profile_id = ${profileId})`,
          sql`exists (select 1 from ${schema.groupmember} as kept where kept.group_id = ${schema.groupmember.groupId} and kept.profile_id is null and lower(trim(kept.email)) = ${normalizedEmail} and (coalesce(kept.created_at, '-infinity'::timestamptz), kept.id) < (coalesce(${schema.groupmember.createdAt}, '-infinity'::timestamptz), ${schema.groupmember.id}))`
        )
      )
    )
    .returning({ id: schema.groupmember.id });

  const claimedRows = await dbClient
    .update(schema.groupmember)
    .set({ profileId })
    .where(emailOnlyRow)
    .returning({ id: schema.groupmember.id, groupId: schema.groupmember.groupId, roleId: schema.groupmember.roleId });

  if (claimedRows.length > 0) {
    const claimedIds = claimedRows.map((row) => row.id);

    await dbClient
      .update(schema.courseEnrollmentGrant)
      .set({ profileId })
      .where(
        and(
          inArray(schema.courseEnrollmentGrant.groupmemberId, claimedIds),
          isNull(schema.courseEnrollmentGrant.profileId)
        )
      );
  }

  return {
    claimed: claimedRows.length,
    removedDuplicates: removed.length,
    claimedGroupIds: claimedRows.filter((row) => Number(row.roleId) === ROLE.STUDENT).map((row) => row.groupId)
  };
}

function mergeClaimResults(results: TEmailOnlyClaimResult[]): TEmailOnlyClaimResult {
  const claimed = results.reduce((sum, result) => sum + result.claimed, 0);
  const removedDuplicates = results.reduce((sum, result) => sum + result.removedDuplicates, 0);
  const claimedGroupIds = [...new Set(results.flatMap((result) => result.claimedGroupIds))];

  return { claimed, removedDuplicates, claimedGroupIds };
}

/**
 * Links each user's email-only rows in these groups to their profile. Where the profile already has a row in a
 * group, the email-only duplicate is deleted instead, and where a group holds the email more than once, only the
 * oldest row is linked. Returns counts and the groups that gained a linked student row.
 */
export async function claimEmailOnlyGroupMembersForGroups(
  groupIds: string[],
  users: Array<{ profileId: string; email?: string | null }>,
  dbClient: DbOrTxClient = db
): Promise<TEmailOnlyClaimResult> {
  const uniqueGroupIds = [...new Set(groupIds)];
  const claimableUsers = users.filter((user) => !isMissingEmail(user.email));

  if (uniqueGroupIds.length === 0 || claimableUsers.length === 0) {
    return { claimed: 0, removedDuplicates: 0, claimedGroupIds: [] };
  }

  try {
    const scope = inArray(schema.groupmember.groupId, uniqueGroupIds);
    const results: TEmailOnlyClaimResult[] = [];
    for (const user of claimableUsers) {
      results.push(await claimEmailOnlyGroupRows(scope, user.profileId, user.email!, dbClient));
    }

    return mergeClaimResults(results);
  } catch (error) {
    console.error('claimEmailOnlyGroupMembersForGroups error:', error);
    throw new Error(
      `Failed to claim email-only group members: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Links every email-only row for `email` in the organization's groups to `profileId`, with the same duplicate rule
 * as `claimEmailOnlyGroupMembersForGroups`.
 */
export async function claimEmailOnlyGroupMembers(
  orgId: string,
  email: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<TEmailOnlyClaimResult> {
  if (isMissingEmail(email)) return { claimed: 0, removedDuplicates: 0, claimedGroupIds: [] };

  try {
    const scope = sql`${schema.groupmember.groupId} in (select ${schema.group.id} from ${schema.group} where ${schema.group.organizationId} = ${orgId})`;

    return await claimEmailOnlyGroupRows(scope, profileId, email, dbClient);
  } catch (error) {
    console.error('claimEmailOnlyGroupMembers error:', error);
    throw new Error(
      `Failed to claim email-only group members: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Attaches `profileId` to the organization's student course memberships that were added by `email` before the
 * person had an account, and to their course grants, in one transaction. Skips a course where the profile is
 * already a member, and links only the oldest row when one course holds the email in more than one letter case.
 * Returns the linked memberships.
 */
export async function linkPendingStudentGroupMembers(
  input: { organizationId: string; email: string; profileId: string },
  dbClient: DbOrTxClient = db
): Promise<TGroupmember[]> {
  if (dbClient === db) {
    return db.transaction((tx) => linkPendingStudentGroupMembers(input, tx));
  }

  try {
    const normalizedEmail = input.email.trim().toLowerCase();
    const organizationGroupIds = dbClient
      .select({ id: schema.group.id })
      .from(schema.group)
      .where(eq(schema.group.organizationId, input.organizationId));
    const profileGroupIds = dbClient
      .select({ groupId: schema.groupmember.groupId })
      .from(schema.groupmember)
      .where(eq(schema.groupmember.profileId, input.profileId));
    const pendingMemberIds = dbClient
      .selectDistinctOn([schema.groupmember.groupId], { id: schema.groupmember.id })
      .from(schema.groupmember)
      .where(
        and(
          isNull(schema.groupmember.profileId),
          eq(schema.groupmember.roleId, ROLE.STUDENT),
          eq(sql`lower(${schema.groupmember.email})`, normalizedEmail),
          inArray(schema.groupmember.groupId, organizationGroupIds),
          notInArray(schema.groupmember.groupId, profileGroupIds)
        )
      )
      .orderBy(schema.groupmember.groupId, schema.groupmember.createdAt, schema.groupmember.id);

    const linked = await dbClient
      .update(schema.groupmember)
      .set({ profileId: input.profileId })
      .where(inArray(schema.groupmember.id, pendingMemberIds))
      .returning();

    if (linked.length > 0) {
      const linkedIds = linked.map((member) => member.id);

      await dbClient
        .update(schema.courseEnrollmentGrant)
        .set({ profileId: input.profileId })
        .where(
          and(
            inArray(schema.courseEnrollmentGrant.groupmemberId, linkedIds),
            isNull(schema.courseEnrollmentGrant.profileId)
          )
        );
    }

    return linked;
  } catch (error) {
    console.error('linkPendingStudentGroupMembers error:', error);
    throw new Error(
      `Failed to link pending course memberships: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function getExistingGroupMembers(
  pairs: Array<{ groupId: string; profileId: string; email?: string | null }>,
  dbClient: DbOrTxClient = db
): Promise<Set<string>> {
  if (pairs.length === 0) return new Set();

  try {
    const groupIds = [...new Set(pairs.map((p) => p.groupId))];
    const profileIds = [...new Set(pairs.map((p) => p.profileId))];

    const rows = await dbClient
      .select({ groupId: schema.groupmember.groupId, profileId: schema.groupmember.profileId })
      .from(schema.groupmember)
      .where(and(inArray(schema.groupmember.groupId, groupIds), inArray(schema.groupmember.profileId, profileIds)));

    const existing = new Set(
      rows
        .filter((row): row is { groupId: string; profileId: string } => Boolean(row.groupId && row.profileId))
        .map((row) => membershipKey(row.groupId, row.profileId))
    );

    const profileIdByGroupAndEmail = new Map<string, string>();
    const emails = new Set<string>();
    for (const pair of pairs) {
      if (!isMissingEmail(pair.email)) {
        const normalizedEmail = normalizeEmail(pair.email!);
        profileIdByGroupAndEmail.set(`${pair.groupId}:${normalizedEmail}`, pair.profileId);
        emails.add(normalizedEmail);
      }
    }

    if (emails.size > 0) {
      const emailOnlyRows = await dbClient
        .select({ groupId: schema.groupmember.groupId, email: schema.groupmember.email })
        .from(schema.groupmember)
        .where(
          and(
            inArray(schema.groupmember.groupId, groupIds),
            isNull(schema.groupmember.profileId),
            inArray(sql`lower(trim(${schema.groupmember.email}))`, [...emails])
          )
        );

      for (const row of emailOnlyRows) {
        if (!row.email) continue;

        const profileId = profileIdByGroupAndEmail.get(`${row.groupId}:${normalizeEmail(row.email)}`);
        if (profileId) {
          existing.add(membershipKey(row.groupId, profileId));
        }
      }
    }

    return existing;
  } catch (error) {
    console.error('getExistingGroupMembers error:', error);
    throw new Error(
      `Failed to check existing group members: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Enroll users in course groups, skipping any existing memberships.
 * Returns the newly inserted memberships. Pass `claimEmailOnlyRows: false` when the caller has not proven the
 * profiles own their emails.
 */
export async function enrollUsersInCourseGroups(
  groupIds: string[],
  users: Array<{ profileId: string; email?: string }>,
  roleId: number,
  dbClient: DbOrTxClient = db,
  options: TClaimEmailOnlyRowsOptions = {}
): Promise<TGroupmember[]> {
  if (groupIds.length === 0 || users.length === 0) return [];

  if (options.claimEmailOnlyRows === false) {
    await assertNoUnclaimedEmailOnlyRows(groupIds, users, dbClient);
  } else {
    await claimEmailOnlyGroupMembersForGroups(groupIds, users, dbClient);
  }

  const pairs = users.flatMap((u) => groupIds.map((groupId) => ({ groupId, profileId: u.profileId })));
  const existingSet = await getExistingGroupMembers(pairs, dbClient);
  const emailByProfile = new Map(users.map((u) => [u.profileId, u.email]));

  const toInsert = pairs
    .filter((p) => !existingSet.has(membershipKey(p.groupId, p.profileId)))
    .map((p) => ({
      groupId: p.groupId,
      roleId,
      profileId: p.profileId,
      email: emailByProfile.get(p.profileId) ?? undefined
    }));
  if (toInsert.length === 0) return [];

  return insertGroupMemberRows(toInsert, dbClient);
}

/**
 * Checks if a profile is already a member of a specific group
 * @param groupId Group ID
 * @param profileId Profile ID
 * @returns true if the user is already a member
 */
export async function isGroupMember(groupId: string, profileId: string): Promise<boolean> {
  try {
    const [existing] = await db
      .select({ id: schema.groupmember.id })
      .from(schema.groupmember)
      .where(and(eq(schema.groupmember.groupId, groupId), eq(schema.groupmember.profileId, profileId)))
      .limit(1);

    return !!existing;
  } catch (error) {
    console.error('isGroupMember error:', error);
    throw new Error(`Failed to check group membership: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Checks if a user is a member of a course's group (any role)
 * @param courseId Course ID
 * @param profileId Profile ID to check
 */
export const isUserCourseMember = async (
  courseId: string,
  profileId: string
): Promise<{ isMember: boolean; organizationId: string | null }> => {
  const result = await db
    .select({ organizationId: schema.group.organizationId, roleId: schema.groupmember.roleId })
    .from(schema.groupmember)
    .innerJoin(schema.course, eq(schema.course.groupId, schema.groupmember.groupId))
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(and(eq(schema.course.id, courseId), eq(schema.groupmember.profileId, profileId)))
    .limit(1);

  return {
    isMember: result.length > 0,
    organizationId: result[0].organizationId
  };
};

/**
 * Course-group member (any role) or org ADMIN. Both require live, `ACTIVE` org
 * membership — a `groupmember` row outlives removal from the org. This join is
 * the single place course access is revoked.
 *
 * Designed for middleware use, to avoid multiple DB queries.
 */
export interface CourseAccessContext {
  /**
   * Whether the user has active access to the course (as an active member of any role,
   * or as an active organization admin).
   */
  isMember: boolean;
  /**
   * Whether the user is part of the teaching team (Tutor or Course Admin in the group,
   * or an active organization admin).
   */
  isTeamMemberOrAdmin: boolean;
  /**
   * Whether the user holds any unrevoked enrollment grant for the course, of any
   * source, or is a course member with no grant history at all. Enrollments made
   * before the grant ledger only have a `groupmember` row until the backfill runs,
   * so they keep access; once any grant exists, only an unrevoked one counts.
   */
  hasLiveGrant: boolean;
}

/**
 * Resolves a user's course access context: whether they are an active member (any role)
 * and whether they are a team member (Tutor/Admin) or Org Admin.
 *
 * Checks active org membership where applicable.
 * Designed for middleware use, to avoid multiple sequential DB queries.
 */
export const getCourseMemberAccess = async (
  courseId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<CourseAccessContext> => {
  const orgMembership = alias(schema.organizationmember, 'org_membership');
  const liveGrant = courseGrantIsLiveSql({ courseId, profileId, groupmemberId: schema.groupmember.id }).as(
    'hasLiveGrant'
  );

  const result = await dbClient
    .select({
      groupMemberId: schema.groupmember.id,
      roleId: schema.groupmember.roleId,
      orgAdminId: schema.organizationmember.id,
      hasLiveGrant: liveGrant
    })
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .leftJoin(
      schema.groupmember,
      and(eq(schema.groupmember.groupId, schema.group.id), eq(schema.groupmember.profileId, profileId))
    )
    .leftJoin(
      schema.organizationmember,
      and(
        eq(schema.organizationmember.organizationId, schema.group.organizationId),
        eq(schema.organizationmember.profileId, profileId),
        eq(schema.organizationmember.roleId, ROLE.ADMIN),
        eq(schema.organizationmember.status, 'ACTIVE')
      )
    )
    .leftJoin(
      orgMembership,
      and(
        eq(orgMembership.organizationId, schema.group.organizationId),
        eq(orgMembership.profileId, profileId),
        eq(orgMembership.status, 'ACTIVE')
      )
    )
    .where(
      and(
        eq(schema.course.id, courseId),
        or(isNull(schema.group.organizationId), isNotNull(orgMembership.id)),
        or(isNotNull(schema.groupmember.id), isNotNull(schema.organizationmember.id))
      )
    )
    .limit(1);

  if (result.length === 0) {
    return { isMember: false, isTeamMemberOrAdmin: false, hasLiveGrant: false };
  }

  const row = result[0];
  const isOrgAdmin = Boolean(row.orgAdminId);
  const isTeam = row.roleId === ROLE.ADMIN || row.roleId === ROLE.TUTOR;

  return {
    isMember: true,
    isTeamMemberOrAdmin: isOrgAdmin || isTeam,
    hasLiveGrant: row.hasLiveGrant ?? false
  };
};

/**
 * Course team member, org ADMIN, or learner with a live enrollment grant, with live `ACTIVE` org
 * membership. A learner whose grants were all revoked keeps their group row but no access.
 */
export const isUserCourseMemberOrOrgAdmin = async (courseId: string, profileId: string): Promise<boolean> => {
  const { isMember, isTeamMemberOrAdmin, hasLiveGrant } = await getCourseMemberAccess(courseId, profileId);

  return isMember && (isTeamMemberOrAdmin || hasLiveGrant);
};

/**
 * Gets a user's role in a course's group
 * @param courseId Course ID
 * @param profileId Profile ID to check
 * @returns Role ID if user is a member, null otherwise
 */
export const getUserCourseRole = async (courseId: string, profileId: string): Promise<number | null> => {
  const result = await db
    .select({ roleId: schema.groupmember.roleId })
    .from(schema.groupmember)
    .innerJoin(schema.course, eq(schema.course.groupId, schema.groupmember.groupId))
    .where(and(eq(schema.course.id, courseId), eq(schema.groupmember.profileId, profileId)))
    .limit(1);

  return result.length > 0 ? Number(result[0].roleId) : null;
};

/**
 * Checks if a user is either:
 * - a team member (ADMIN or TUTOR) of the course's group, OR
 * - an ADMIN of the organization that owns the course's group.
 */
export const isCourseTeamMemberOrOrgAdmin = async (
  courseId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> => {
  const { isTeamMemberOrAdmin } = await getCourseMemberAccess(courseId, profileId, dbClient);
  return isTeamMemberOrAdmin;
};

/** Whether an active member of the organization is an ADMIN or TUTOR of at least one of its courses. */
export const isCourseTeacherInOrg = async (
  orgId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<boolean> => {
  const result = await dbClient
    .select({ courseId: schema.course.id })
    .from(schema.groupmember)
    .innerJoin(schema.group, eq(schema.group.id, schema.groupmember.groupId))
    .innerJoin(schema.course, eq(schema.course.groupId, schema.group.id))
    .innerJoin(
      schema.organizationmember,
      and(
        eq(schema.organizationmember.organizationId, schema.group.organizationId),
        eq(schema.organizationmember.profileId, schema.groupmember.profileId),
        eq(schema.organizationmember.status, 'ACTIVE')
      )
    )
    .where(
      and(
        eq(schema.group.organizationId, orgId),
        eq(schema.groupmember.profileId, profileId),
        inArray(schema.groupmember.roleId, [ROLE.ADMIN, ROLE.TUTOR]),
        ne(schema.course.status, 'DELETED')
      )
    )
    .limit(1);

  return result.length > 0;
};

/**
 * Active org tutor who mentors a cohort that includes this course.
 * Cohort role must be ADMIN or TUTOR. Org-only tutors are not included.
 */
export const isActiveOrgTutorOfCourseCohort = async (courseId: string, profileId: string): Promise<boolean> => {
  const result = await db
    .select({ cohortMemberId: schema.cohortMember.id })
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .innerJoin(
      schema.organizationmember,
      and(
        eq(schema.organizationmember.organizationId, schema.group.organizationId),
        eq(schema.organizationmember.profileId, profileId),
        eq(schema.organizationmember.roleId, ROLE.TUTOR),
        eq(schema.organizationmember.status, 'ACTIVE')
      )
    )
    .innerJoin(schema.cohort, eq(schema.cohort.organizationId, schema.group.organizationId))
    .innerJoin(
      schema.cohortCourse,
      and(eq(schema.cohortCourse.cohortId, schema.cohort.id), eq(schema.cohortCourse.courseId, schema.course.id))
    )
    .innerJoin(
      schema.cohortMember,
      and(
        eq(schema.cohortMember.cohortId, schema.cohort.id),
        eq(schema.cohortMember.profileId, profileId),
        or(eq(schema.cohortMember.roleId, ROLE.ADMIN), eq(schema.cohortMember.roleId, ROLE.TUTOR))
      )
    )
    .where(eq(schema.course.id, courseId))
    .limit(1);

  return result.length > 0;
};

/**
 * Course group ADMIN/TUTOR, org ADMIN, or an active org tutor who mentors a cohort
 * that includes the course. Students and org-only tutors return false.
 */
export const canAccessCourseSubmissions = async (courseId: string, profileId: string): Promise<boolean> => {
  const isTeamOrOrgAdmin = await isCourseTeamMemberOrOrgAdmin(courseId, profileId);

  if (isTeamOrOrgAdmin) {
    return true;
  }

  return isActiveOrgTutorOfCourseCohort(courseId, profileId);
};

/**
 * Resolves program-based access to a course.
 * Returns the course group/org context plus the matched program member role.
 */
export async function getCourseProgramAccess(
  courseId: string,
  profileId: string
): Promise<{
  courseId: string;
  courseGroupId: string;
  organizationId: string | null;
  profileEmail: string | null;
  roleId: number;
} | null> {
  try {
    const result = await db
      .select({
        courseId: schema.course.id,
        courseGroupId: schema.group.id,
        organizationId: schema.group.organizationId,
        profileEmail: schema.profile.email,
        roleId: schema.programMember.roleId
      })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .innerJoin(schema.programCourse, eq(schema.course.id, schema.programCourse.courseId))
      .innerJoin(
        schema.program,
        and(eq(schema.program.id, schema.programCourse.programId), eq(schema.program.status, 'ACTIVE'))
      )
      .innerJoin(
        schema.programMember,
        and(eq(schema.programMember.programId, schema.program.id), eq(schema.programMember.profileId, profileId))
      )
      .leftJoin(schema.profile, eq(schema.programMember.profileId, schema.profile.id))
      .where(eq(schema.course.id, courseId))
      .orderBy(asc(schema.programMember.roleId))
      .limit(1);

    if (result.length === 0) {
      return null;
    }

    return {
      ...result[0],
      roleId: Number(result[0].roleId)
    };
  } catch (error) {
    console.error('getCourseProgramAccess error:', error);
    throw new Error(`Failed to get course program access: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Sets a profile's course roles in one org to their current org role. Role ids ascend by
 * privilege (ADMIN 1, TUTOR 2, STUDENT 3), so this demotes outranking course roles and
 * promotes lagging ones — a student invited as tutor or admin teaches every course
 * they already belong to, and a demoted member keeps no elevated course access.
 * A course row that becomes STUDENT without a live enrollment grant gets an `ADMIN_ADD`
 * grant, since learner access needs one.
 *
 * @returns the number of course roles that were updated
 */
export async function syncCourseRolesToOrgRole(
  orgId: string,
  profileId: string,
  orgRoleId: number,
  dbClient?: DbOrTxClient
): Promise<number> {
  if (!dbClient) {
    return db.transaction((tx) => syncCourseRolesToOrgRole(orgId, profileId, orgRoleId, tx));
  }

  try {
    const orgGroupIds = dbClient
      .select({ id: schema.group.id })
      .from(schema.group)
      .where(eq(schema.group.organizationId, orgId));

    const updated = await dbClient
      .update(schema.groupmember)
      .set({ roleId: orgRoleId })
      .where(
        and(
          eq(schema.groupmember.profileId, profileId),
          ne(schema.groupmember.roleId, orgRoleId),
          inArray(schema.groupmember.groupId, orgGroupIds)
        )
      )
      .returning({ id: schema.groupmember.id });

    if (orgRoleId === ROLE.STUDENT && updated.length > 0) {
      await grantDemotedStudentRows(
        updated.map((row) => row.id),
        dbClient
      );
    }

    return updated.length;
  } catch (error) {
    console.error('syncCourseRolesToOrgRole error:', error);
    throw new Error(`Failed to sync course roles: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

async function grantDemotedStudentRows(groupmemberIds: string[], dbClient: DbOrTxClient): Promise<void> {
  const idList = sql.join(
    groupmemberIds.map((id) => sql`${id}`),
    sql`, `
  );

  await dbClient.execute(sql`
    INSERT INTO ${schema.courseEnrollmentGrant} (groupmember_id, course_id, profile_id, source, granted_at)
    SELECT gm.id, c.id, gm.profile_id, 'ADMIN_ADD', now()
    FROM ${schema.groupmember} gm
    JOIN ${schema.course} c ON c.group_id = gm.group_id
    WHERE gm.id IN (${idList})
      AND NOT EXISTS (
        SELECT 1 FROM ${schema.courseEnrollmentGrant} live_grant
        WHERE live_grant.groupmember_id = gm.id AND live_grant.revoked_at IS NULL
      )
    ON CONFLICT (groupmember_id, course_id, source, cohort_id, learning_path_id)
    DO UPDATE SET revoked_at = NULL, granted_at = now()
  `);
}

/**
 * Resolves the course group an org ADMIN may act in before they have a `groupmember` row.
 * Returns null when the profile is not an admin of the course's organization.
 */
export async function getCourseOrgAdminAccess(
  courseId: string,
  profileId: string
): Promise<{ courseGroupId: string; organizationId: string | null } | null> {
  try {
    const result = await db
      .select({
        courseGroupId: schema.group.id,
        organizationId: schema.group.organizationId
      })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .innerJoin(
        schema.organizationmember,
        and(
          eq(schema.organizationmember.organizationId, schema.group.organizationId),
          eq(schema.organizationmember.profileId, profileId),
          eq(schema.organizationmember.roleId, ROLE.ADMIN),
          // Feeds `ensureCourseGroupMemberId`, which can create a membership.
          eq(schema.organizationmember.status, 'ACTIVE')
        )
      )
      .where(eq(schema.course.id, courseId))
      .limit(1);

    return result[0] ?? null;
  } catch (error) {
    console.error('getCourseOrgAdminAccess error:', error);
    throw new Error(
      `Failed to get course org admin access: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Gets the group member ID for a user in a course
 * @param courseId Course ID
 * @param profileId Profile ID
 * @returns Group member ID or null if not found
 */
export const getGroupMemberIdByCourseAndProfile = async (
  courseId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<string | null> => {
  const result = await dbClient
    .select({ id: schema.groupmember.id })
    .from(schema.groupmember)
    .innerJoin(schema.course, eq(schema.course.groupId, schema.groupmember.groupId))
    .where(and(eq(schema.course.id, courseId), eq(schema.groupmember.profileId, profileId)))
    .limit(1);

  return result.length > 0 ? result[0].id : null;
};

/**
 * Returns the membership row id and role for a profile in a group.
 * Used by re-join paths to restore a grant only for STUDENT members.
 */
export async function getGroupMemberByGroupAndProfile(
  groupId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<{ id: string; roleId: number } | null> {
  try {
    const [row] = await dbClient
      .select({ id: schema.groupmember.id, roleId: schema.groupmember.roleId })
      .from(schema.groupmember)
      .where(and(eq(schema.groupmember.groupId, groupId), eq(schema.groupmember.profileId, profileId)))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getGroupMemberByGroupAndProfile error:', error);
    throw new Error(`Failed to resolve group membership: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Returns the groupmember id for a profile in a group, or null when absent. */
export async function getGroupMemberIdByGroupAndProfile(
  groupId: string,
  profileId: string,
  dbClient: DbOrTxClient = db
): Promise<string | null> {
  // getGroupMemberByGroupAndProfile already logs and wraps its errors.
  const member = await getGroupMemberByGroupAndProfile(groupId, profileId, dbClient);

  return member?.id ?? null;
}

export async function insertGroupMembersOnConflictDoNothing(
  values: TNewGroupmember[],
  dbClient: DbOrTxClient = db
): Promise<TGroupmember[]> {
  if (values.length === 0) return [];
  for (const member of values) {
    if (!member.profileId && !member.email) {
      throw new Error('Cannot add group member without a profileId or email');
    }
  }

  try {
    await claimEmailOnlyRowsForPairs(values, dbClient);

    return await insertGroupMemberRows(values, dbClient);
  } catch (error) {
    console.error('insertGroupMembersOnConflictDoNothing error:', error);
    throw new Error(`Failed to insert group members: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Raises the STUDENT rows of the given profiles in the given groups to `roleId`. Rows that already
 * hold another role are left as they are.
 *
 * @returns the number of rows that were promoted
 */
export async function promoteStudentGroupMembers(
  groupIds: string[],
  profileIds: string[],
  roleId: number,
  dbClient: DbOrTxClient = db
): Promise<number> {
  if (groupIds.length === 0 || profileIds.length === 0) return 0;

  try {
    const promoted = await dbClient
      .update(schema.groupmember)
      .set({ roleId })
      .where(
        and(
          inArray(schema.groupmember.groupId, groupIds),
          inArray(schema.groupmember.profileId, profileIds),
          eq(schema.groupmember.roleId, ROLE.STUDENT)
        )
      )
      .returning({ id: schema.groupmember.id });

    return promoted.length;
  } catch (error) {
    console.error('promoteStudentGroupMembers error:', error);
    throw new Error(`Failed to promote group members: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getOrgIdsByGroupIds(groupIds: string[]): Promise<string[]> {
  if (groupIds.length === 0) {
    return [];
  }

  try {
    const rows = await db
      .selectDistinct({ orgId: schema.group.organizationId })
      .from(schema.group)
      .where(inArray(schema.group.id, groupIds));

    return rows.map((row) => row.orgId).filter((orgId): orgId is string => Boolean(orgId));
  } catch (error) {
    console.error('getOrgIdsByGroupIds error:', error);
    throw new Error(
      `Failed to get organization IDs for groups: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

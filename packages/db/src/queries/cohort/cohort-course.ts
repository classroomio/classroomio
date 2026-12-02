import * as schema from '@db/schema';

import { and, asc, eq, inArray, isNull, sql, type SQL, type SQLWrapper } from 'drizzle-orm';

import { ROLE } from '@cio/utils/constants';
import { db, type DbOrTxClient } from '@db/drizzle';

export type TCourseEnrollmentGroup = {
  groupId: string;
  cohortCourseId: string | null;
  cohortId: string | null;
  cohortName: string | null;
  cohortStatus: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED' | null;
  startsAt: string | null;
  endsAt: string | null;
  addedAt: string | null;
};

export type TCohortCourseLink = typeof schema.cohortCourse.$inferSelect;

/**
 * True when `groupIdColumn` is one of the course's enrollment groups: its Direct group (`course.group_id`)
 * or the group of one of its cohort links. Requires `course` to be in the query unaliased.
 */
export function courseOwnsGroupSql(groupIdColumn: SQLWrapper): SQL {
  return sql`(${schema.course.groupId} = ${groupIdColumn} or exists (
    select 1 from ${schema.cohortCourse}
    where ${schema.cohortCourse.courseId} = ${schema.course.id} and ${schema.cohortCourse.groupId} = ${groupIdColumn}
  ))`;
}

/** Enrollment group ids of the course with this id (Direct first, then cohort links), as a subquery. */
export function courseEnrollmentGroupIdsSql(courseId: string | SQLWrapper): SQL {
  return sql`(
    select ${schema.course.groupId} from ${schema.course} where ${schema.course.id} = ${courseId} and ${schema.course.groupId} is not null
    union all
    select ${schema.cohortCourse.groupId} from ${schema.cohortCourse}
    where ${schema.cohortCourse.courseId} = ${courseId} and ${schema.cohortCourse.groupId} is not null
  )`;
}

/**
 * False for a group that belongs to a cohort link the student cannot use right now: its cohort is not ACTIVE, or
 * the link's access window has not opened or has closed. Direct groups are always open.
 */
export function enrollmentGroupOpenSql(groupIdColumn: SQLWrapper): SQL {
  return sql`not exists (
    select 1 from ${schema.cohortCourse}
    inner join ${schema.cohort} on ${schema.cohort.id} = ${schema.cohortCourse.cohortId}
    where ${schema.cohortCourse.groupId} = ${groupIdColumn}
      and (
        ${schema.cohort.status} <> 'ACTIVE'
        or (${schema.cohortCourse.startsAt} is not null and ${schema.cohortCourse.startsAt} > now())
        or (${schema.cohortCourse.endsAt} is not null and ${schema.cohortCourse.endsAt} <= now())
      )
  )`;
}

/** A groupmember row that grants access now: staff always, students only through an open enrollment group. */
export function enrollmentGrantsAccessSql(groupmember: { roleId: SQLWrapper; groupId: SQLWrapper }): SQL {
  return sql`(${groupmember.roleId} <> ${ROLE.STUDENT} or ${enrollmentGroupOpenSql(groupmember.groupId)})`;
}

/** Direct group first, then each cohort link in the order it was added. */
export async function getCourseEnrollmentGroups(
  courseId: string,
  dbClient: DbOrTxClient = db
): Promise<TCourseEnrollmentGroup[]> {
  try {
    const [course] = await dbClient
      .select({ groupId: schema.course.groupId })
      .from(schema.course)
      .where(eq(schema.course.id, courseId))
      .limit(1);

    const links = await dbClient
      .select({
        groupId: schema.cohortCourse.groupId,
        cohortCourseId: schema.cohortCourse.id,
        cohortId: schema.cohort.id,
        cohortName: schema.cohort.name,
        cohortStatus: schema.cohort.status,
        startsAt: schema.cohortCourse.startsAt,
        endsAt: schema.cohortCourse.endsAt,
        addedAt: schema.cohortCourse.addedAt
      })
      .from(schema.cohortCourse)
      .innerJoin(schema.cohort, eq(schema.cohort.id, schema.cohortCourse.cohortId))
      .where(eq(schema.cohortCourse.courseId, courseId))
      .orderBy(asc(schema.cohortCourse.addedAt), asc(schema.cohortCourse.id));

    const direct: TCourseEnrollmentGroup[] = course?.groupId
      ? [
          {
            groupId: course.groupId,
            cohortCourseId: null,
            cohortId: null,
            cohortName: null,
            cohortStatus: null,
            startsAt: null,
            endsAt: null,
            addedAt: null
          }
        ]
      : [];
    const cohortGroups = links.flatMap((link) => (link.groupId ? [{ ...link, groupId: link.groupId }] : []));

    return [...direct, ...cohortGroups];
  } catch (error) {
    console.error('getCourseEnrollmentGroups error:', error);
    throw new Error(
      `Failed to get course enrollment groups: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function getCohortCourseLink(
  cohortId: string,
  courseId: string,
  dbClient: DbOrTxClient = db
): Promise<TCohortCourseLink | null> {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.cohortCourse)
      .where(and(eq(schema.cohortCourse.cohortId, cohortId), eq(schema.cohortCourse.courseId, courseId)))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getCohortCourseLink error:', error);
    throw new Error(`Failed to get cohort course link: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getCohortCourseLinkById(
  cohortCourseId: string,
  dbClient: DbOrTxClient = db
): Promise<TCohortCourseLink | null> {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.cohortCourse)
      .where(eq(schema.cohortCourse.id, cohortCourseId))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getCohortCourseLinkById error:', error);
    throw new Error(`Failed to get cohort course link: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getCohortCourseByGroupId(
  groupId: string,
  dbClient: DbOrTxClient = db
): Promise<TCohortCourseLink | null> {
  try {
    const [row] = await dbClient
      .select()
      .from(schema.cohortCourse)
      .where(eq(schema.cohortCourse.groupId, groupId))
      .limit(1);

    return row ?? null;
  } catch (error) {
    console.error('getCohortCourseByGroupId error:', error);
    throw new Error(
      `Failed to get cohort course by group: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** Every link of a cohort, with its course's organization so a missing group can be created in the right org. */
export async function listCohortCourseLinks(cohortId: string, dbClient: DbOrTxClient = db) {
  try {
    return await dbClient
      .select({
        id: schema.cohortCourse.id,
        courseId: schema.cohortCourse.courseId,
        groupId: schema.cohortCourse.groupId,
        directGroupId: schema.course.groupId,
        organizationId: schema.group.organizationId
      })
      .from(schema.cohortCourse)
      .innerJoin(schema.course, eq(schema.course.id, schema.cohortCourse.courseId))
      .leftJoin(schema.group, eq(schema.group.id, schema.course.groupId))
      .where(eq(schema.cohortCourse.cohortId, cohortId))
      .orderBy(asc(schema.cohortCourse.addedAt), asc(schema.cohortCourse.id));
  } catch (error) {
    console.error('listCohortCourseLinks error:', error);
    throw new Error(`Failed to list cohort course links: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/** Creates the link's enrollment group and stores it on the link. No-op when the link already has one. */
export async function createCohortCourseGroup(
  link: { id: string; organizationId: string | null; name: string },
  dbClient: DbOrTxClient = db
): Promise<string> {
  try {
    const [group] = await dbClient
      .insert(schema.group)
      .values({ name: link.name, description: 'Cohort enrollment group', organizationId: link.organizationId })
      .returning({ id: schema.group.id });
    if (!group) throw new Error('Group insert returned no row');

    const [updated] = await dbClient
      .update(schema.cohortCourse)
      .set({ groupId: group.id })
      .where(and(eq(schema.cohortCourse.id, link.id), isNull(schema.cohortCourse.groupId)))
      .returning({ groupId: schema.cohortCourse.groupId });

    if (updated?.groupId) return updated.groupId;

    const existing = await getCohortCourseLinkById(link.id, dbClient);
    if (!existing?.groupId) throw new Error('Cohort course link not found');

    return existing.groupId;
  } catch (error) {
    console.error('createCohortCourseGroup error:', error);
    throw new Error(
      `Failed to create cohort course group: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function updateCohortCourseWindow(
  cohortCourseId: string,
  window: { startsAt?: string | null; endsAt?: string | null },
  dbClient: DbOrTxClient = db
): Promise<TCohortCourseLink | null> {
  try {
    const [row] = await dbClient
      .update(schema.cohortCourse)
      .set(window)
      .where(eq(schema.cohortCourse.id, cohortCourseId))
      .returning();

    return row ?? null;
  } catch (error) {
    console.error('updateCohortCourseWindow error:', error);
    throw new Error(
      `Failed to update cohort course window: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** A profile's STUDENT enrollments in a cohort's link groups, with the course each one belongs to. */
export async function listCohortStudentEnrollments(cohortId: string, profileId: string, dbClient: DbOrTxClient = db) {
  try {
    return await dbClient
      .select({ groupMemberId: schema.groupmember.id, courseId: schema.cohortCourse.courseId })
      .from(schema.cohortCourse)
      .innerJoin(schema.groupmember, eq(schema.groupmember.groupId, schema.cohortCourse.groupId))
      .where(
        and(
          eq(schema.cohortCourse.cohortId, cohortId),
          eq(schema.groupmember.profileId, profileId),
          eq(schema.groupmember.roleId, ROLE.STUDENT)
        )
      );
  } catch (error) {
    console.error('listCohortStudentEnrollments error:', error);
    throw new Error(
      `Failed to list cohort student enrollments: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Members of the course in `groupIds` when given. Otherwise every student enrollment plus the staff of the Direct
 * group: staff also hold a row in each cohort link group, and listing those would repeat them.
 * Requires `course` to be in the query unaliased.
 */
export function courseMembershipSql(
  groupmember: { groupId: SQLWrapper; roleId: SQLWrapper },
  groupIds?: string[]
): SQL {
  if (groupIds) {
    return and(courseOwnsGroupSql(groupmember.groupId), inArray(groupmember.groupId as never, groupIds))!;
  }

  return and(
    courseOwnsGroupSql(groupmember.groupId),
    sql`(${groupmember.roleId} = ${ROLE.STUDENT} or ${groupmember.groupId} = ${schema.course.groupId})`
  )!;
}

/**
 * Raw-SQL condition: the lesson progress row aliased `progressAlias` belongs to this enrollment, or is a legacy row of
 * the same profile written before progress rows carried an enrollment.
 */
export function progressOfEnrollmentSql(progressAlias: string, member: { id: SQLWrapper; profileId: SQLWrapper }): SQL {
  const progress = sql.raw(progressAlias);

  return sql`(${progress}.group_member_id = ${member.id} or (${progress}.group_member_id is null and ${progress}.profile_id = ${member.profileId}))`;
}

/** The cohort link whose group holds this enrollment, or null for a Direct enrollment. */
export async function getCohortCourseIdForGroupMember(
  groupMemberId: string,
  dbClient: DbOrTxClient = db
): Promise<string | null> {
  try {
    const [row] = await dbClient
      .select({ id: schema.cohortCourse.id })
      .from(schema.groupmember)
      .innerJoin(schema.cohortCourse, eq(schema.cohortCourse.groupId, schema.groupmember.groupId))
      .where(eq(schema.groupmember.id, groupMemberId))
      .limit(1);

    return row?.id ?? null;
  } catch (error) {
    console.error('getCohortCourseIdForGroupMember error:', error);
    throw new Error(
      `Failed to get cohort link for enrollment: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Moves a cohort link's enrollments into the course's Direct group before the link is removed, so students keep
 * access and progress. Staff rows are dropped (staff already hold a Direct row); students who already have a Direct
 * enrollment stay behind in the link group. Posts addressed to the link go to Direct. Returns how many stayed.
 */
export async function moveLinkEnrollmentsToDirect(
  linkGroupId: string,
  directGroupId: string,
  dbClient: DbOrTxClient = db
): Promise<number> {
  try {
    await dbClient
      .delete(schema.groupmember)
      .where(and(eq(schema.groupmember.groupId, linkGroupId), sql`${schema.groupmember.roleId} <> ${ROLE.STUDENT}`));

    await dbClient.execute(sql`
      update ${schema.groupmember} as moving
      set group_id = ${directGroupId}
      where moving.group_id = ${linkGroupId}
        and not exists (
          select 1 from ${schema.groupmember} as direct
          where direct.group_id = ${directGroupId}
            and (direct.profile_id = moving.profile_id or (moving.email is not null and direct.email = moving.email))
        )
    `);

    await dbClient
      .update(schema.courseNewsfeed)
      .set({ groupId: directGroupId })
      .where(eq(schema.courseNewsfeed.groupId, linkGroupId));

    const [remaining] = await dbClient
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.groupmember)
      .where(eq(schema.groupmember.groupId, linkGroupId));

    return remaining?.count ?? 0;
  } catch (error) {
    console.error('moveLinkEnrollmentsToDirect error:', error);
    throw new Error(
      `Failed to move cohort enrollments to the course: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

export async function deleteGroupById(groupId: string, dbClient: DbOrTxClient = db): Promise<void> {
  try {
    await dbClient.delete(schema.group).where(eq(schema.group.id, groupId));
  } catch (error) {
    console.error('deleteGroupById error:', error);
    throw new Error(`Failed to delete group: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

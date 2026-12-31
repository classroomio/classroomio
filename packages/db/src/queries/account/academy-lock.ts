import * as schema from '@db/schema';

import { and, asc, desc, eq, inArray, isNotNull, isNull, notInArray, or } from 'drizzle-orm';

import { ROLE } from '@cio/utils/constants';
import { db, type DbOrTxClient } from '@db/drizzle';

export type ChildAcademy = {
  id: string;
  name: string;
  siteName: string | null;
  createdAt: string;
  studentLockAt: string | null;
};

/** Ids of every account root that has at least one child academy. */
export async function listAccountRootIdsWithChildren(dbClient: DbOrTxClient = db): Promise<string[]> {
  const rows = await dbClient
    .selectDistinct({ rootId: schema.organization.parentOrganizationId })
    .from(schema.organization)
    .where(isNotNull(schema.organization.parentOrganizationId));

  return rows.flatMap((row) => (row.rootId ? [row.rootId] : []));
}

/** Child academies of an account root, most recently created first. */
export async function listChildAcademies(rootId: string, dbClient: DbOrTxClient = db): Promise<ChildAcademy[]> {
  return dbClient
    .select({
      id: schema.organization.id,
      name: schema.organization.name,
      siteName: schema.organization.siteName,
      createdAt: schema.organization.createdAt,
      studentLockAt: schema.organization.studentLockAt
    })
    .from(schema.organization)
    .where(eq(schema.organization.parentOrganizationId, rootId))
    .orderBy(desc(schema.organization.createdAt), desc(schema.organization.id));
}

/** Sets the student lock date on academies that have none and returns the ids it set. An existing date is never moved. */
export async function setStudentLockWhereUnset(
  orgIds: string[],
  lockAt: Date,
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  if (orgIds.length === 0) return [];

  const rows = await dbClient
    .update(schema.organization)
    .set({ studentLockAt: lockAt.toISOString() })
    .where(and(inArray(schema.organization.id, orgIds), isNull(schema.organization.studentLockAt)))
    .returning({ id: schema.organization.id });

  return rows.map((row) => row.id);
}

/**
 * Clears the student lock on every child academy of a root, except the ones listed in `keepLockedIds`. Returns the
 * ids it cleared.
 */
export async function clearStudentLocks(
  rootId: string,
  keepLockedIds: string[] = [],
  dbClient: DbOrTxClient = db
): Promise<string[]> {
  const rows = await dbClient
    .update(schema.organization)
    .set({ studentLockAt: null })
    .where(
      and(
        eq(schema.organization.parentOrganizationId, rootId),
        isNotNull(schema.organization.studentLockAt),
        keepLockedIds.length > 0 ? notInArray(schema.organization.id, keepLockedIds) : undefined
      )
    )
    .returning({ id: schema.organization.id });

  return rows.map((row) => row.id);
}

/** The account owner: the longest-standing verified admin of the account root. */
export async function getAccountOwner(
  rootId: string,
  dbClient: DbOrTxClient = db
): Promise<{ email: string; fullname: string; orgName: string; siteName: string | null } | null> {
  const [row] = await dbClient
    .select({
      memberEmail: schema.organizationmember.email,
      profileEmail: schema.profile.email,
      fullname: schema.profile.fullname,
      orgName: schema.organization.name,
      siteName: schema.organization.siteName
    })
    .from(schema.organizationmember)
    .innerJoin(schema.organization, eq(schema.organization.id, schema.organizationmember.organizationId))
    .leftJoin(schema.profile, eq(schema.profile.id, schema.organizationmember.profileId))
    .where(
      and(
        eq(schema.organizationmember.organizationId, rootId),
        eq(schema.organizationmember.roleId, ROLE.ADMIN),
        eq(schema.organizationmember.verified, true),
        or(isNotNull(schema.profile.email), isNotNull(schema.organizationmember.email))
      )
    )
    .orderBy(asc(schema.organizationmember.createdAt), asc(schema.organizationmember.id))
    .limit(1);

  const email = row?.profileEmail || row?.memberEmail;
  if (!row || !email) return null;

  return { email, fullname: row.fullname ?? '', orgName: row.orgName, siteName: row.siteName };
}

export type StudentLockTarget = { id: string; studentLockAt: string | null };

export async function getStudentLockTargetById(orgId: string, dbClient: DbOrTxClient = db) {
  const [row] = await dbClient
    .select({ id: schema.organization.id, studentLockAt: schema.organization.studentLockAt })
    .from(schema.organization)
    .where(eq(schema.organization.id, orgId))
    .limit(1);

  return row ?? null;
}

export async function getStudentLockTargetBySiteName(siteName: string, dbClient: DbOrTxClient = db) {
  const [row] = await dbClient
    .select({ id: schema.organization.id, studentLockAt: schema.organization.studentLockAt })
    .from(schema.organization)
    .where(eq(schema.organization.siteName, siteName))
    .limit(1);

  return row ?? null;
}

/** The organization that owns a course, found by the course slug. */
export async function getStudentLockTargetByCourseSlug(courseSlug: string, dbClient: DbOrTxClient = db) {
  const [row] = await dbClient
    .select({ id: schema.organization.id, studentLockAt: schema.organization.studentLockAt })
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .innerJoin(schema.organization, eq(schema.group.organizationId, schema.organization.id))
    .where(eq(schema.course.slug, courseSlug))
    .limit(1);

  return row ?? null;
}

/** The organization that owns a course, found by the course id. */
export async function getStudentLockTargetByCourseId(courseId: string, dbClient: DbOrTxClient = db) {
  const [row] = await dbClient
    .select({ id: schema.organization.id, studentLockAt: schema.organization.studentLockAt })
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .innerJoin(schema.organization, eq(schema.group.organizationId, schema.organization.id))
    .where(eq(schema.course.id, courseId))
    .limit(1);

  return row ?? null;
}

/** The organization that owns a cohort, found by the cohort id. */
export async function getStudentLockTargetByCohortId(cohortId: string, dbClient: DbOrTxClient = db) {
  const [row] = await dbClient
    .select({ id: schema.organization.id, studentLockAt: schema.organization.studentLockAt })
    .from(schema.cohort)
    .innerJoin(schema.organization, eq(schema.cohort.organizationId, schema.organization.id))
    .where(eq(schema.cohort.id, cohortId))
    .limit(1);

  return row ?? null;
}

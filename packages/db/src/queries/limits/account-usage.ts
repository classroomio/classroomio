import * as schema from '@db/schema';

import { and, count, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';

import { ROLE } from '@cio/utils/constants';
import { db, type DbOrTxClient } from '@db/drizzle';
import { inviteHoldsSeatSql } from '../organization/invite-status';

/** Account root, then every child academy, for any organization id in the account. */
export async function listAccountOrgIdsFor(orgId: string, dbClient: DbOrTxClient = db): Promise<string[]> {
  const [org] = await dbClient
    .select({ id: schema.organization.id, parentOrganizationId: schema.organization.parentOrganizationId })
    .from(schema.organization)
    .where(eq(schema.organization.id, orgId))
    .limit(1);

  if (!org) return [orgId];

  const rootId = org.parentOrganizationId ?? org.id;
  const rows = await dbClient
    .select({ id: schema.organization.id })
    .from(schema.organization)
    .where(or(eq(schema.organization.id, rootId), eq(schema.organization.parentOrganizationId, rootId)));

  return [rootId, ...rows.map((row) => row.id).filter((id) => id !== rootId)];
}

/** Student memberships holding a seat across the account. Archived and revoked or expired invitees do not count. */
export async function countAccountStudents(orgIds: string[], dbClient: DbOrTxClient = db): Promise<number> {
  const [row] = await dbClient
    .select({ count: count(schema.organizationmember.id) })
    .from(schema.organizationmember)
    .where(
      and(
        inArray(schema.organizationmember.organizationId, orgIds),
        eq(schema.organizationmember.roleId, ROLE.STUDENT),
        ne(schema.organizationmember.status, 'ARCHIVED'),
        inviteHoldsSeatSql
      )
    );

  return Number(row?.count ?? 0);
}

/**
 * Distinct people holding an admin or tutor seat anywhere in the account, plus distinct pending team invitations for
 * addresses that do not already hold a seat. One person in several academies is one seat.
 */
export async function countAccountTeamSeats(
  orgIds: string[],
  options: { includePendingInvites?: boolean } = {},
  dbClient: DbOrTxClient = db
): Promise<number> {
  const includePending = options.includePendingInvites !== false;

  const rows = await dbClient.execute(sql`
    SELECT COUNT(*)::int AS count FROM (
      SELECT COALESCE(m.profile_id::text, lower(m.email)) AS person
      FROM organizationmember m
      WHERE m.organization_id IN (${sql.join(
        orgIds.map((id) => sql`${id}`),
        sql`, `
      )})
        AND m.role_id IN (${ROLE.ADMIN}, ${ROLE.TUTOR})
        AND m.status <> 'ARCHIVED'
        AND COALESCE(m.profile_id::text, lower(m.email)) IS NOT NULL
      UNION
      SELECT lower(i.email) AS person
      FROM organization_invite i
      WHERE ${includePending ? sql`TRUE` : sql`FALSE`} AND i.organization_id IN (${sql.join(
        orgIds.map((id) => sql`${id}`),
        sql`, `
      )})
        AND i.role_id IN (${ROLE.ADMIN}, ${ROLE.TUTOR})
        AND i.accepted_at IS NULL
        AND i.is_revoked = false
        AND i.expires_at > now()
        AND i.email IS NOT NULL
        AND NOT EXISTS (
          SELECT 1
          FROM organizationmember m2
          WHERE m2.organization_id IN (${sql.join(
            orgIds.map((id) => sql`${id}`),
            sql`, `
          )})
            AND m2.role_id IN (${ROLE.ADMIN}, ${ROLE.TUTOR})
            AND m2.status <> 'ARCHIVED'
            AND lower(m2.email) = lower(i.email)
        )
    ) seats
  `);
  const [row] = rows as unknown as Array<{ count: number | string }>;

  return Number(row?.count ?? 0);
}

/** Bytes of uploaded (non-external) media across the account. Exercise recordings from students are not metered. */
export async function sumAccountStorageBytes(orgIds: string[], dbClient: DbOrTxClient = db): Promise<number> {
  const [row] = await dbClient
    .select({ totalBytes: sql<number>`coalesce(sum(${schema.asset.byteSize}), 0)::bigint` })
    .from(schema.asset)
    .where(
      and(
        inArray(schema.asset.organizationId, orgIds),
        eq(schema.asset.isExternal, false),
        ne(schema.asset.status, 'archived'),
        sql`coalesce(${schema.asset.metadata}->>'source', '') <> 'exercise_video_recording'`
      )
    );

  return Number(row?.totalBytes ?? 0);
}

/** Courses across the account that count toward a course limit: not deleted and not templates. */
export async function countAccountCourses(orgIds: string[], dbClient: DbOrTxClient = db): Promise<number> {
  const [row] = await dbClient
    .select({ count: count() })
    .from(schema.course)
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .where(
      and(
        inArray(schema.group.organizationId, orgIds),
        eq(schema.course.isTemplate, false),
        ne(schema.course.status, 'DELETED')
      )
    );

  return Number(row?.count ?? 0);
}

/** Locks the account root row so concurrent additions across the account queue behind one another. */
export async function lockAccountRoot(orgId: string, dbClient: DbOrTxClient = db): Promise<string> {
  const [org] = await dbClient
    .select({ id: schema.organization.id, parentOrganizationId: schema.organization.parentOrganizationId })
    .from(schema.organization)
    .where(eq(schema.organization.id, orgId))
    .limit(1);

  const rootId = org?.parentOrganizationId ?? orgId;

  await dbClient
    .select({ id: schema.organization.id })
    .from(schema.organization)
    .where(and(eq(schema.organization.id, rootId), isNull(schema.organization.parentOrganizationId)))
    .for('update');

  return rootId;
}

/** Lower-cased emails of people holding an admin or tutor seat in any academy of the account. */
export async function listAccountTeamSeatEmails(orgId: string, dbClient: DbOrTxClient = db): Promise<string[]> {
  const orgIds = await listAccountOrgIdsFor(orgId, dbClient);
  const rows = await dbClient
    .select({ email: schema.organizationmember.email })
    .from(schema.organizationmember)
    .where(
      and(
        inArray(schema.organizationmember.organizationId, orgIds),
        inArray(schema.organizationmember.roleId, [ROLE.ADMIN, ROLE.TUTOR]),
        ne(schema.organizationmember.status, 'ARCHIVED')
      )
    );

  return [...new Set(rows.flatMap((row) => (row.email ? [row.email.toLowerCase()] : [])))];
}

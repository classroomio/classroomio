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

/**
 * Distinct people holding a learner seat anywhere in the account. One person enrolled in several academies is one
 * seat. A joined member is keyed by its profile. A member who has not joined yet is keyed by the counted learner or
 * profile that owns its email, else by the lower-cased email, so a pending invite to someone already counted is not a
 * second seat. Archived members and invitees whose latest invite was revoked or expired do not count.
 */
export async function countAccountStudents(orgIds: string[], dbClient: DbOrTxClient = db): Promise<number> {
  if (!orgIds.length) return 0;

  const orgIdList = sql.join(
    orgIds.map((id) => sql`${id}`),
    sql`, `
  );

  const rows = await dbClient.execute(sql`
    WITH students AS (
      SELECT
        ${schema.organizationmember.id} AS member_id,
        ${schema.organizationmember.profileId} AS profile_id,
        lower(${schema.organizationmember.email}) AS member_email
      FROM ${schema.organizationmember}
      WHERE ${schema.organizationmember.organizationId} IN (${orgIdList})
        AND ${schema.organizationmember.roleId} = ${ROLE.STUDENT}
        AND ${schema.organizationmember.status} <> 'ARCHIVED'
        AND ${inviteHoldsSeatSql}
    ),
    joined_learners AS (
      SELECT s.profile_id::text AS person, s.member_email, lower(p.email) AS profile_email
      FROM students s
      LEFT JOIN profile p ON p.id = s.profile_id
      WHERE s.profile_id IS NOT NULL
    ),
    pending_emails AS (
      SELECT DISTINCT s.member_email
      FROM students s
      WHERE s.profile_id IS NULL AND s.member_email IS NOT NULL
    ),
    email_profiles AS (
      SELECT lower(p.email) AS email, min(p.id::text) AS profile_key
      FROM profile p
      WHERE lower(p.email) IN (SELECT member_email FROM pending_emails)
      GROUP BY lower(p.email)
    )
    SELECT COUNT(*)::int AS count FROM (
      SELECT jl.person FROM joined_learners jl
      UNION
      SELECT COALESCE(
        (
          SELECT min(jl2.person)
          FROM joined_learners jl2
          WHERE jl2.member_email = pe.member_email OR jl2.profile_email = pe.member_email
        ),
        ep.profile_key,
        pe.member_email
      ) AS person
      FROM pending_emails pe
      LEFT JOIN email_profiles ep ON ep.email = pe.member_email
      UNION
      SELECT 'member:' || s.member_id::text AS person
      FROM students s
      WHERE s.profile_id IS NULL AND s.member_email IS NULL
    ) learners
  `);
  const [row] = rows as unknown as Array<{ count: number | string }>;

  return Number(row?.count ?? 0);
}

/**
 * Distinct people holding an admin or tutor seat anywhere in the account, plus distinct pending team invitations for
 * addresses that do not already hold a seat. One person in several academies is one seat. A member row is keyed by its
 * profile, or by the profile that owns its email; an invite to the member's own or profile email is not a second seat.
 */
export async function countAccountTeamSeats(
  orgIds: string[],
  options: { includePendingInvites?: boolean } = {},
  dbClient: DbOrTxClient = db
): Promise<number> {
  const includePending = options.includePendingInvites !== false;
  const orgIdList = sql.join(
    orgIds.map((id) => sql`${id}`),
    sql`, `
  );

  const rows = await dbClient.execute(sql`
    WITH team_members AS (
      SELECT m.profile_id, lower(m.email) AS member_email
      FROM organizationmember m
      WHERE m.organization_id IN (${orgIdList})
        AND m.role_id IN (${ROLE.ADMIN}, ${ROLE.TUTOR})
        AND m.status <> 'ARCHIVED'
    ),
    pending_invites AS (
      SELECT DISTINCT lower(i.email) AS invite_email
      FROM organization_invite i
      WHERE ${includePending ? sql`TRUE` : sql`FALSE`}
        AND i.organization_id IN (${orgIdList})
        AND i.role_id IN (${ROLE.ADMIN}, ${ROLE.TUTOR})
        AND i.accepted_at IS NULL
        AND i.is_revoked = false
        AND i.expires_at > now()
        AND i.email IS NOT NULL
    ),
    email_profiles AS (
      SELECT lower(p.email) AS email, min(p.id::text) AS profile_key
      FROM profile p
      WHERE lower(p.email) IN (
        SELECT member_email FROM team_members WHERE profile_id IS NULL AND member_email IS NOT NULL
        UNION
        SELECT invite_email FROM pending_invites
      )
      GROUP BY lower(p.email)
    ),
    seat_members AS (
      SELECT
        COALESCE(tm.profile_id::text, ep.profile_key, tm.member_email) AS person,
        tm.member_email,
        lower(p.email) AS profile_email
      FROM team_members tm
      LEFT JOIN profile p ON p.id = tm.profile_id
      LEFT JOIN email_profiles ep ON tm.profile_id IS NULL AND ep.email = tm.member_email
    )
    SELECT COUNT(*)::int AS count FROM (
      SELECT s.person FROM seat_members s WHERE s.person IS NOT NULL
      UNION
      SELECT COALESCE(ep.profile_key, pi.invite_email) AS person
      FROM pending_invites pi
      LEFT JOIN email_profiles ep ON ep.email = pi.invite_email
      WHERE NOT EXISTS (
        SELECT 1
        FROM seat_members s2
        WHERE s2.member_email = pi.invite_email OR s2.profile_email = pi.invite_email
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

/** Lower-cased member and profile emails of people holding an admin or tutor seat in any academy of the account. */
export async function listAccountTeamSeatEmails(orgId: string, dbClient: DbOrTxClient = db): Promise<string[]> {
  const orgIds = await listAccountOrgIdsFor(orgId, dbClient);
  const rows = await dbClient
    .select({ email: schema.organizationmember.email, profileEmail: schema.profile.email })
    .from(schema.organizationmember)
    .leftJoin(schema.profile, eq(schema.profile.id, schema.organizationmember.profileId))
    .where(
      and(
        inArray(schema.organizationmember.organizationId, orgIds),
        inArray(schema.organizationmember.roleId, [ROLE.ADMIN, ROLE.TUTOR]),
        ne(schema.organizationmember.status, 'ARCHIVED')
      )
    );

  const emails = rows
    .flatMap((row) => [row.email, row.profileEmail])
    .filter((email): email is string => Boolean(email));

  return [...new Set(emails.map((email) => email.toLowerCase()))];
}

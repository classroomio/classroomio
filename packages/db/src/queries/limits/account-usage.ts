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
 * The CTEs that key every learner seat in the account to one person, ending in `learners(person)`. A joined member is
 * keyed by its profile. A member who has not joined yet is keyed by the counted learner or profile that owns its email,
 * else by the lower-cased email. Archived members and invitees whose latest invite was revoked or expired hold no seat.
 */
function accountLearnersCte(orgIds: string[]) {
  const orgIdList = sql.join(
    orgIds.map((id) => sql`${id}`),
    sql`, `
  );

  return sql`
    students AS (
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
    ),
    learners AS (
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
    )
  `;
}

/**
 * Distinct people holding a learner seat anywhere in the account. One person enrolled in several academies is one
 * seat, and a pending invite to someone already counted is not a second seat.
 */
export async function countAccountStudents(orgIds: string[], dbClient: DbOrTxClient = db): Promise<number> {
  if (!orgIds.length) return 0;

  const rows = await dbClient.execute(sql`
    WITH ${accountLearnersCte(orgIds)}
    SELECT COUNT(*)::int AS count FROM learners
  `);
  const [row] = rows as unknown as Array<{ count: number | string }>;

  return Number(row?.count ?? 0);
}

/**
 * Distinct learner seats inside each organization on its own, under the same rules as `countAccountStudents`. A person
 * enrolled in several academies counts in each, so the values can sum to more than the account total.
 */
export async function countStudentsByOrganization(
  orgIds: string[],
  dbClient: DbOrTxClient = db
): Promise<Map<string, number>> {
  const counts = await Promise.all(orgIds.map((orgId) => countAccountStudents([orgId], dbClient)));

  return new Map(orgIds.map((orgId, index) => [orgId, counts[index]]));
}

/**
 * A person about to take a learner seat: a profile, an email, or an existing member row whose profile and email are
 * read from the database. Fields given override the member row's.
 */
export type StudentSeatCandidate = {
  profileId?: string | null;
  email?: string | null;
  memberId?: number | null;
};

export type StudentSeatCandidateStatus = {
  /** The person this candidate resolves to, shared by candidates who are the same person. */
  personKey: string;
  /** Already holds a learner seat somewhere in the account, so adding them takes no new seat. */
  counted: boolean;
};

/**
 * Resolves each candidate to a person with the keying `countAccountStudents` uses and reports whether that person
 * already holds a learner seat in the account. A candidate is counted when their profile is a counted learner, or when
 * their email holds a seat that would fold into them: a pending invite's email, or, for a candidate without a profile,
 * a counted learner's member or profile email. An email that belongs to another profile never makes a profile counted,
 * so a stale member email cannot borrow someone else's seat.
 * Statuses come back in candidate order, with the account's current learner count.
 */
export async function getStudentSeatCandidateStatuses(
  orgIds: string[],
  candidates: StudentSeatCandidate[],
  dbClient: DbOrTxClient = db
): Promise<{ currentCount: number; statuses: StudentSeatCandidateStatus[] }> {
  if (!orgIds.length || !candidates.length) {
    const currentCount = await countAccountStudents(orgIds, dbClient);
    const statuses = candidates.map((candidate, index) => ({
      personKey: candidate.profileId ?? candidate.email?.trim().toLowerCase() ?? `candidate:${index}`,
      counted: false
    }));

    return { currentCount, statuses };
  }

  const candidateRows = candidates.map((candidate, index) => ({
    idx: index,
    member_id: candidate.memberId ?? null,
    profile_id: candidate.profileId ?? null,
    email: candidate.email?.trim() || null
  }));
  const candidatesJson = JSON.stringify(candidateRows);

  const rows = await dbClient.execute(sql`
    WITH ${accountLearnersCte(orgIds)},
    candidate_rows AS (
      SELECT
        c.idx,
        COALESCE(c.profile_id, m.profile_id)::text AS profile_key,
        lower(COALESCE(c.email, m.email)) AS email
      FROM jsonb_to_recordset(${candidatesJson}::jsonb) AS c(idx int, member_id bigint, profile_id uuid, email text)
      LEFT JOIN organizationmember m ON m.id = c.member_id
    ),
    candidate_keys AS (
      SELECT
        cr.idx,
        cr.profile_key,
        cr.email,
        CASE WHEN cr.email IS NULL THEN NULL ELSE COALESCE(
          (
            SELECT min(jl.person)
            FROM joined_learners jl
            WHERE jl.member_email = cr.email OR jl.profile_email = cr.email
          ),
          (SELECT min(p.id::text) FROM profile p WHERE lower(p.email) = cr.email),
          cr.email
        ) END AS email_key
      FROM candidate_rows cr
    )
    SELECT
      ck.idx,
      COALESCE(ck.profile_key, ck.email_key, 'candidate:' || ck.idx::text) AS person_key,
      EXISTS (
        SELECT 1
        FROM learners l
        WHERE l.person = ck.profile_key
          OR (
            l.person = ck.email_key
            AND (ck.profile_key IS NULL OR ck.email_key = ck.profile_key OR ck.email_key = ck.email)
          )
      ) AS counted,
      (SELECT COUNT(*)::int FROM learners) AS current_count
    FROM candidate_keys ck
    ORDER BY ck.idx
  `);
  const resultRows = rows as unknown as Array<{
    idx: number;
    person_key: string;
    counted: boolean;
    current_count: number | string;
  }>;

  const currentCount = Number(resultRows[0]?.current_count ?? 0);
  const statuses = resultRows.map((row) => ({ personKey: row.person_key, counted: Boolean(row.counted) }));

  return { currentCount, statuses };
}

/**
 * How many distinct people among `candidates` would take a new learner seat in the account: candidates already
 * counted take none, and candidates who resolve to the same person take one.
 */
export async function countNewAccountStudents(
  orgIds: string[],
  candidates: StudentSeatCandidate[],
  dbClient: DbOrTxClient = db
): Promise<{ currentCount: number; newStudents: number }> {
  const { currentCount, statuses } = await getStudentSeatCandidateStatuses(orgIds, candidates, dbClient);
  const newPeople = new Set(statuses.filter((status) => !status.counted).map((status) => status.personKey));

  return { currentCount, newStudents: newPeople.size };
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

/** Whether this person already holds an admin or tutor seat in any of the account's organizations. */
export async function holdsAccountTeamSeat(
  orgIds: string[],
  person: { profileId: string; email: string },
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  if (orgIds.length === 0) return false;

  const [row] = await dbClient
    .select({ id: schema.organizationmember.id })
    .from(schema.organizationmember)
    .where(
      and(
        inArray(schema.organizationmember.organizationId, orgIds),
        inArray(schema.organizationmember.roleId, [ROLE.ADMIN, ROLE.TUTOR]),
        ne(schema.organizationmember.status, 'ARCHIVED'),
        or(
          eq(schema.organizationmember.profileId, person.profileId),
          sql`lower(${schema.organizationmember.email}) = ${person.email.toLowerCase()}`
        )
      )
    )
    .limit(1);

  return Boolean(row);
}

/**
 * Every writer that turns a course row into a learner row also leaves a live
 * enrollment grant tied to the learner's profile. Each test builds its own
 * fixture inside a transaction and rolls it back. Skipped without a database.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import type { DbOrTxClient } from '@cio/db/drizzle';
import { claimEmailOnlyGroupMembers, syncCourseRolesToOrgRole } from '@cio/db/queries/group';
import { ROLE } from '@cio/utils/constants';

import { hasDatabase, insertCourse, insertOrganization, insertProfile, withRollback } from './fixtures/learner-db';

async function insertCourseRow(
  tx: DbOrTxClient,
  groupId: string,
  row: { profileId: string | null; roleId: number; email?: string }
) {
  const groupMemberId = randomUUID();
  await tx.execute(sql`
    INSERT INTO groupmember (id, group_id, profile_id, role_id, email)
    VALUES (${groupMemberId}, ${groupId}, ${row.profileId}, ${row.roleId}, ${row.email ?? null})`);

  return groupMemberId;
}

async function liveGrants(tx: DbOrTxClient, groupMemberId: string) {
  const result = await tx.execute(sql`
    SELECT profile_id, source FROM course_enrollment_grant
    WHERE groupmember_id = ${groupMemberId} AND revoked_at IS NULL`);

  return Array.from(result as unknown as Array<{ profile_id: string | null; source: string }>);
}

describe.skipIf(!hasDatabase)('enrollment grant writers (database)', () => {
  it('grants a course row the org role sync turns into a student row', async () => {
    await withRollback(async (tx) => {
      const orgId = await insertOrganization(tx, 'Org');
      const profileId = await insertProfile(tx, 'former-tutor');
      const course = await insertCourse(tx, orgId, 'Course', { lessons: 1 });
      const groupMemberId = await insertCourseRow(tx, course.groupId, { profileId, roleId: ROLE.TUTOR });

      const updated = await syncCourseRolesToOrgRole(orgId, profileId, ROLE.STUDENT, tx);

      expect(updated).toBe(1);
      expect(await liveGrants(tx, groupMemberId)).toEqual([{ profile_id: profileId, source: 'ADMIN_ADD' }]);
    });
  }, 30000);

  it('reactivates a revoked grant instead of leaving the student row without one', async () => {
    await withRollback(async (tx) => {
      const orgId = await insertOrganization(tx, 'Org');
      const profileId = await insertProfile(tx, 'returning');
      const course = await insertCourse(tx, orgId, 'Course', { lessons: 1 });
      const groupMemberId = await insertCourseRow(tx, course.groupId, { profileId, roleId: ROLE.TUTOR });
      await tx.execute(sql`
        INSERT INTO course_enrollment_grant (groupmember_id, course_id, profile_id, source, revoked_at)
        VALUES (${groupMemberId}, ${course.courseId}, ${profileId}, 'ADMIN_ADD', now())`);

      await syncCourseRolesToOrgRole(orgId, profileId, ROLE.STUDENT, tx);

      expect(await liveGrants(tx, groupMemberId)).toEqual([{ profile_id: profileId, source: 'ADMIN_ADD' }]);
    });
  }, 30000);

  it('adds no grant when the sync promotes a student row to staff', async () => {
    await withRollback(async (tx) => {
      const orgId = await insertOrganization(tx, 'Org');
      const profileId = await insertProfile(tx, 'new-tutor');
      const course = await insertCourse(tx, orgId, 'Course', { lessons: 1 });
      const groupMemberId = await insertCourseRow(tx, course.groupId, { profileId, roleId: ROLE.STUDENT });

      await syncCourseRolesToOrgRole(orgId, profileId, ROLE.TUTOR, tx);

      expect(await liveGrants(tx, groupMemberId)).toEqual([]);
    });
  }, 30000);

  it('ties a pending invite grant to the profile that claims the invite', async () => {
    await withRollback(async (tx) => {
      const orgId = await insertOrganization(tx, 'Org');
      const profileId = await insertProfile(tx, 'invitee');
      const email = `invitee-${profileId}@learner.test`;
      const course = await insertCourse(tx, orgId, 'Course', { lessons: 1 });
      const groupMemberId = await insertCourseRow(tx, course.groupId, {
        profileId: null,
        roleId: ROLE.STUDENT,
        email
      });
      await tx.execute(sql`
        INSERT INTO course_enrollment_grant (groupmember_id, course_id, profile_id, source)
        VALUES (${groupMemberId}, ${course.courseId}, NULL, 'INVITE')`);

      const result = await claimEmailOnlyGroupMembers(orgId, email, profileId, tx);

      expect(result.claimed).toBe(1);
      expect(await liveGrants(tx, groupMemberId)).toEqual([{ profile_id: profileId, source: 'INVITE' }]);
    });
  }, 30000);
});

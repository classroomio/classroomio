import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import { getCourseMemberAccess, isUserCourseMemberOrOrgAdmin } from '@cio/db/queries/group';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('course access with the enrollment grant ledger (database)', () => {
  const orgId = randomUUID();
  const siteName = `grant-access-${orgId.slice(0, 8)}`;
  const profileIds: string[] = [];
  let groupId = '';
  let courseId = '';

  const enrollStudent = async (label: string) => {
    const email = `${label}-${siteName}@grant-access.test`;
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db
      .insert(schema.profile)
      .values({ id: userRow.id, fullname: label, username: `${label}-${siteName}`, email });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: userRow.id, roleId: ROLE.STUDENT, verified: true, status: 'ACTIVE' });
    const [member] = await db
      .insert(schema.groupmember)
      .values({ groupId, profileId: userRow.id, roleId: ROLE.STUDENT })
      .returning();
    profileIds.push(userRow.id);

    return { profileId: userRow.id, groupmemberId: member.id };
  };

  beforeAll(async () => {
    await db.insert(schema.organization).values({ id: orgId, name: `Grant access ${siteName}`, siteName });
    const [group] = await db.insert(schema.group).values({ name: 'Grant access', organizationId: orgId }).returning();
    groupId = group.id;
    const [course] = await db
      .insert(schema.course)
      .values({ title: 'Grant access', description: '', groupId, slug: siteName, isPublished: true, status: 'ACTIVE' })
      .returning();
    courseId = course.id;
  });

  afterAll(async () => {
    await db.delete(schema.course).where(eq(schema.course.id, courseId));
    await db.delete(schema.groupmember).where(eq(schema.groupmember.groupId, groupId));
    await db.delete(schema.group).where(eq(schema.group.id, groupId));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    await db.delete(schema.profile).where(inArray(schema.profile.id, profileIds));
    await db.delete(schema.user).where(inArray(schema.user.id, profileIds));
  });

  it('keeps access for a student enrolled before the grant ledger, with no grant yet', async () => {
    const student = await enrollStudent('legacy');

    const access = await getCourseMemberAccess(courseId, student.profileId);

    expect(access.hasLiveGrant).toBe(true);
  });

  it('gives access to a student with an unrevoked grant', async () => {
    const student = await enrollStudent('granted');
    await db
      .insert(schema.courseEnrollmentGrant)
      .values({ groupmemberId: student.groupmemberId, courseId, profileId: student.profileId, source: 'IMPORT' });

    const access = await getCourseMemberAccess(courseId, student.profileId);

    expect(access.hasLiveGrant).toBe(true);
  });

  it('denies access once every grant the student held is revoked', async () => {
    const student = await enrollStudent('revoked');
    const revokedAt = new Date().toISOString();
    await db.insert(schema.courseEnrollmentGrant).values({
      groupmemberId: student.groupmemberId,
      courseId,
      profileId: student.profileId,
      source: 'IMPORT',
      revokedAt
    });

    const access = await getCourseMemberAccess(courseId, student.profileId);

    expect(access.hasLiveGrant).toBe(false);
    expect(await isUserCourseMemberOrOrgAdmin(courseId, student.profileId)).toBe(false);
  });

  it('counts a student with a live grant as a course member', async () => {
    const student = await enrollStudent('member-granted');
    await db
      .insert(schema.courseEnrollmentGrant)
      .values({ groupmemberId: student.groupmemberId, courseId, profileId: student.profileId, source: 'IMPORT' });

    expect(await isUserCourseMemberOrOrgAdmin(courseId, student.profileId)).toBe(true);
  });
});

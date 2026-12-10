import { and, eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { ROLE } from '@cio/utils/constants';

vi.mock('@cio/tracking', async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>();

  return { ...original, trackServerEvent: vi.fn() };
});

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('email-only claims without proven ownership (database)', () => {
  const suffix = Date.now();
  const organizationIds: string[] = [];
  const groupIds: string[] = [];
  const cohortIds: string[] = [];
  const profileIds: string[] = [];
  const userIds: string[] = [];

  let organizationId = '';
  let learnerId = '';

  function memberEmail(label: string) {
    return `${label}-${suffix}@unproven.test`;
  }

  async function createProfile(label: string, emailVerified: boolean) {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');

    const email = memberEmail(label);
    const [user] = await db.insert(schema.user).values({ name: label, email, emailVerified }).returning();
    await db.insert(schema.profile).values({ id: user.id, fullname: label, username: `${label}-${suffix}`, email });

    userIds.push(user.id);
    profileIds.push(user.id);

    return user.id;
  }

  async function createCourseGroup(orgId: string, label: string) {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');

    const [group] = await db
      .insert(schema.group)
      .values({ name: `${label}-${suffix}`, organizationId: orgId })
      .returning();
    const [course] = await db
      .insert(schema.course)
      .values({ title: label, description: label, groupId: group.id, isPublished: true, slug: `${label}-${suffix}` })
      .returning({ id: schema.course.id });

    groupIds.push(group.id);

    return { groupId: group.id, courseId: course.id };
  }

  async function createCohort(orgId: string, label: string) {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');

    const [cohort] = await db
      .insert(schema.cohort)
      .values({ organizationId: orgId, name: `${label}-${suffix}` })
      .returning({ id: schema.cohort.id });

    cohortIds.push(cohort.id);

    return cohort.id;
  }

  async function insertEmailOnlyGroupMember(groupId: string, email: string, roleId: number) {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');

    const [row] = await db.insert(schema.groupmember).values({ groupId, roleId, email }).returning();

    return row;
  }

  async function groupMemberRows(groupId: string, email: string) {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');

    return db
      .select()
      .from(schema.groupmember)
      .where(
        and(eq(schema.groupmember.groupId, groupId), eq(sql`lower(${schema.groupmember.email})`, email.toLowerCase()))
      );
  }

  async function organizationMemberRow(orgId: string, profileId: string) {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');

    const [row] = await db
      .select()
      .from(schema.organizationmember)
      .where(
        and(eq(schema.organizationmember.organizationId, orgId), eq(schema.organizationmember.profileId, profileId))
      );

    return row ?? null;
  }

  beforeAll(async () => {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
    const { createOrganization } = await import('@db/queries/organization');

    const organization = await createOrganization({ name: `unproven-${suffix}` });
    organizationId = organization.id;
    organizationIds.push(organizationId);

    learnerId = await createProfile('learner', false);
  });

  afterAll(async () => {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');

    if (groupIds.length > 0) {
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
      await db.delete(schema.course).where(inArray(schema.course.groupId, groupIds));
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }
    if (cohortIds.length > 0) {
      await db.delete(schema.cohortMember).where(inArray(schema.cohortMember.cohortId, cohortIds));
      await db.delete(schema.cohort).where(inArray(schema.cohort.id, cohortIds));
    }
    if (organizationIds.length > 0) {
      await db
        .delete(schema.organizationmember)
        .where(inArray(schema.organizationmember.organizationId, organizationIds));
      await db.delete(schema.organization).where(inArray(schema.organization.id, organizationIds));
    }
    if (userIds.length > 0) {
      await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
      await db.delete(schema.user).where(inArray(schema.user.id, userIds));
    }
  });

  it('refuses a self-enrolling unverified account instead of claiming an invited tutor course row', async () => {
    const { enrollInCourse } = await import('@api/services/course/invite');
    const { groupId, courseId } = await createCourseGroup(organizationId, 'self-enroll-staff');
    const email = memberEmail('tutor');

    const tutorRow = await insertEmailOnlyGroupMember(groupId, email, ROLE.TUTOR);

    await expect(
      enrollInCourse(courseId, { id: learnerId, email, emailVerified: false } as never, {})
    ).rejects.toMatchObject({ statusCode: 403, code: 'EMAIL_NOT_VERIFIED' });

    const rows = await groupMemberRows(groupId, email);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: tutorRow.id, profileId: null, roleId: ROLE.TUTOR });
    expect(await organizationMemberRow(organizationId, learnerId)).toBeNull();
  });

  it('self-enrolls an unverified account that has no access waiting on its email', async () => {
    const { enrollInCourse } = await import('@api/services/course/invite');
    const { groupId, courseId } = await createCourseGroup(organizationId, 'self-enroll-fresh');
    const email = memberEmail('fresh');

    const result = await enrollInCourse(courseId, { id: learnerId, email, emailVerified: false } as never, {});

    const rows = await groupMemberRows(groupId, email);

    expect(result.success).toBe(true);
    expect(rows).toHaveLength(1);
    expect(rows[0].profileId).toBe(learnerId);
    expect(rows[0].roleId).toBe(ROLE.STUDENT);
  });

  it('still claims the invited student row for a self-enrolling verified account', async () => {
    const { enrollInCourse } = await import('@api/services/course/invite');
    const { groupId, courseId } = await createCourseGroup(organizationId, 'self-enroll-student');
    const email = memberEmail('student');

    const invitedRow = await insertEmailOnlyGroupMember(groupId, email, ROLE.STUDENT);
    const verifiedLearnerId = await createProfile('verified-learner', true);

    const result = await enrollInCourse(courseId, { id: verifiedLearnerId, email, emailVerified: true } as never, {});

    const rows = await groupMemberRows(groupId, email);

    expect(result.success).toBe(true);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(invitedRow.id);
    expect(rows[0].profileId).toBe(verifiedLearnerId);
    expect(rows[0].roleId).toBe(ROLE.STUDENT);
  });

  it('refuses to add a group member for an email that still has an unclaimed row', async () => {
    const { addGroupMember } = await import('@cio/db/queries/group');
    const { groupId } = await createCourseGroup(organizationId, 'unproven-add');
    const email = memberEmail('staff');

    const tutorRow = await insertEmailOnlyGroupMember(groupId, email, ROLE.TUTOR);

    await expect(
      addGroupMember({ groupId, roleId: ROLE.STUDENT, profileId: learnerId, email }, undefined, {
        claimEmailOnlyRows: false
      })
    ).rejects.toMatchObject({ statusCode: 403, code: 'EMAIL_NOT_VERIFIED' });

    const rows = await groupMemberRows(groupId, email);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: tutorRow.id, profileId: null, roleId: ROLE.TUTOR });
  });

  it('claims the staff row again once the caller proves the email', async () => {
    const { addGroupMember } = await import('@cio/db/queries/group');
    const { groupId } = await createCourseGroup(organizationId, 'proven-add');
    const email = memberEmail('staff-proven');

    const tutorRow = await insertEmailOnlyGroupMember(groupId, email, ROLE.TUTOR);

    const [member] = await addGroupMember({ groupId, roleId: ROLE.STUDENT, profileId: learnerId, email }, undefined, {
      claimEmailOnlyRows: true
    });

    const rows = await groupMemberRows(groupId, email);

    expect(member.id).toBe(tutorRow.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].profileId).toBe(learnerId);
    expect(rows[0].roleId).toBe(ROLE.TUTOR);
  });

  it('refuses a bulk enrollment whose email still has an unclaimed row', async () => {
    const { enrollUsersInCourseGroups } = await import('@cio/db/queries/group');
    const first = await createCourseGroup(organizationId, 'unproven-enroll-1');
    const second = await createCourseGroup(organizationId, 'unproven-enroll-2');
    const email = memberEmail('bulk');

    const tutorRow = await insertEmailOnlyGroupMember(first.groupId, email, ROLE.TUTOR);

    await expect(
      enrollUsersInCourseGroups(
        [first.groupId, second.groupId],
        [{ profileId: learnerId, email }],
        ROLE.STUDENT,
        undefined,
        {
          claimEmailOnlyRows: false
        }
      )
    ).rejects.toMatchObject({ statusCode: 403, code: 'EMAIL_NOT_VERIFIED' });

    const firstRows = await groupMemberRows(first.groupId, email);

    expect(firstRows).toHaveLength(1);
    expect(firstRows[0]).toMatchObject({ id: tutorRow.id, profileId: null });
    expect(await groupMemberRows(second.groupId, email)).toHaveLength(0);
  });

  it('refuses a cohort join for an email that still has an unclaimed row', async () => {
    const { insertCohortMemberIfAbsent } = await import('@cio/db/queries/cohort');
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');
    const cohortId = await createCohort(organizationId, 'unproven-cohort');
    const email = memberEmail('cohort');

    const [emailOnlyRow] = await db
      .insert(schema.cohortMember)
      .values({ cohortId, roleId: ROLE.STUDENT, email })
      .returning();

    await expect(
      insertCohortMemberIfAbsent({ cohortId, roleId: ROLE.STUDENT, profileId: learnerId, email }, undefined, {
        claimEmailOnlyRows: false
      })
    ).rejects.toMatchObject({ statusCode: 403, code: 'EMAIL_NOT_VERIFIED' });

    const rows = await db
      .select()
      .from(schema.cohortMember)
      .where(
        and(
          eq(schema.cohortMember.cohortId, cohortId),
          eq(sql`lower(${schema.cohortMember.email})`, email.toLowerCase())
        )
      );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: emailOnlyRow.id, profileId: null });
  });

  it('claims the email-only cohort row once the caller proves the email', async () => {
    const { insertCohortMemberIfAbsent } = await import('@cio/db/queries/cohort');
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');
    const cohortId = await createCohort(organizationId, 'proven-cohort');
    const email = memberEmail('cohort-proven');

    await db.insert(schema.cohortMember).values({ cohortId, roleId: ROLE.STUDENT, email });

    const created = await insertCohortMemberIfAbsent(
      { cohortId, roleId: ROLE.STUDENT, profileId: learnerId, email },
      undefined,
      { claimEmailOnlyRows: true }
    );

    const rows = await db
      .select()
      .from(schema.cohortMember)
      .where(
        and(
          eq(schema.cohortMember.cohortId, cohortId),
          eq(sql`lower(${schema.cohortMember.email})`, email.toLowerCase())
        )
      );

    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(created?.id);
    expect(rows[0].profileId).toBe(learnerId);
  });

  it('refuses invite enrollment through an unproven email instead of claiming an invited tutor row', async () => {
    const { enrollOrganizationInviteUserCore } = await import('@cio/core/services/organization/invite-enrollment');
    const { db } = await import('@db/drizzle');
    const { groupId, courseId } = await createCourseGroup(organizationId, 'invite-unproven');
    const email = memberEmail('invite-tutor');

    const tutorRow = await insertEmailOnlyGroupMember(groupId, email, ROLE.TUTOR);

    await expect(
      enrollOrganizationInviteUserCore(db, {
        courseIds: [courseId],
        cohortIds: [],
        pathIds: [],
        organizationId,
        profileId: learnerId,
        email,
        roleId: ROLE.STUDENT,
        identityProven: false
      })
    ).rejects.toMatchObject({ statusCode: 403, code: 'EMAIL_NOT_VERIFIED' });

    const rows = await groupMemberRows(groupId, email);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: tutorRow.id, profileId: null, roleId: ROLE.TUTOR });
  });

  it('claims the invited tutor row for invite enrollment once the email is proven', async () => {
    const { enrollOrganizationInviteUserCore } = await import('@cio/core/services/organization/invite-enrollment');
    const { db } = await import('@db/drizzle');
    const { groupId, courseId } = await createCourseGroup(organizationId, 'invite-proven');
    const email = memberEmail('invite-tutor-proven');

    const tutorRow = await insertEmailOnlyGroupMember(groupId, email, ROLE.TUTOR);

    await enrollOrganizationInviteUserCore(db, {
      courseIds: [courseId],
      cohortIds: [],
      pathIds: [],
      organizationId,
      profileId: learnerId,
      email,
      roleId: ROLE.STUDENT,
      identityProven: true
    });

    const rows = await groupMemberRows(groupId, email);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: tutorRow.id, profileId: learnerId, roleId: ROLE.TUTOR });
  });
});

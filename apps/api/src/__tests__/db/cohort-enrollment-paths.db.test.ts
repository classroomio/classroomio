import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import { getEnrolledCourses } from '@cio/db/queries/course';
import { isUserCourseMemberOrOrgAdmin } from '@cio/db/queries/group';
import { createOrganization } from '@cio/db/queries/organization';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

import { listCohortCourses, removeCohortMemberService } from '@api/services/cohort/cohort';
import { INVITE_LINK_HANDLERS } from '@api/services/invite-link/handlers';
import { assignAudienceToCourses, importAudienceMembers } from '@api/services/organization/audience';
import { acceptOrganizationInviteById } from '@api/services/organization/invite';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('adding a student to a cohort that already has a course (database)', () => {
  const suffix = `${Date.now()}`;
  const userIds: string[] = [];
  let organizationId = '';
  let cohortId = '';
  let courseId = '';
  let directGroupId = '';
  let teacherId = '';

  async function createPerson(label: string, orgRoleId: number | null) {
    const id = randomUUID();
    const email = `${label}-${suffix}@cohort-paths.test`;
    userIds.push(id);
    await db.insert(schema.user).values({ id, name: label, email, emailVerified: true });
    await db.insert(schema.profile).values({ id, fullname: label, username: `${label}-${suffix}`, email });
    if (orgRoleId) {
      await db
        .insert(schema.organizationmember)
        .values({ organizationId, profileId: id, roleId: orgRoleId, email, verified: true });
    }

    return { id, email };
  }

  async function enrolledGroupIds(profileId: string) {
    const rows = await db
      .select({ groupId: schema.groupmember.groupId })
      .from(schema.groupmember)
      .where(eq(schema.groupmember.profileId, profileId));

    return rows.map((row) => row.groupId);
  }

  async function cohortGroupId() {
    const [link] = await db
      .select({ groupId: schema.cohortCourse.groupId })
      .from(schema.cohortCourse)
      .where(and(eq(schema.cohortCourse.cohortId, cohortId), eq(schema.cohortCourse.courseId, courseId)));

    return link.groupId!;
  }

  async function expectInCohortAndListed(profileId: string) {
    expect(await enrolledGroupIds(profileId)).toEqual([await cohortGroupId()]);

    const courses = await getEnrolledCourses({ orgId: organizationId, profileId });
    expect(courses.map((course) => course.id)).toEqual([courseId]);
  }

  beforeAll(async () => {
    const organization = await createOrganization({
      name: `cohort-paths-${suffix}`,
      siteName: `cohort-paths-${suffix}`
    });
    organizationId = organization.id;
    teacherId = (await createPerson('teacher', ROLE.ADMIN)).id;

    const [group] = await db.insert(schema.group).values({ name: 'Direct', organizationId }).returning();
    directGroupId = group.id;
    const [course] = await db
      .insert(schema.course)
      .values({ title: 'Cohort course', description: 'Fixture', groupId: directGroupId, isPublished: true })
      .returning();
    courseId = course.id;
    const [cohort] = await db.insert(schema.cohort).values({ name: 'Batch A', organizationId }).returning();
    cohortId = cohort.id;
    await db.insert(schema.cohortCourse).values({ cohortId, courseId });
  });

  afterAll(async () => {
    if (!organizationId) return;

    await db.delete(schema.organizationInvite).where(eq(schema.organizationInvite.organizationId, organizationId));
    await db.delete(schema.cohortCourse).where(eq(schema.cohortCourse.cohortId, cohortId));
    await db.delete(schema.cohortMember).where(eq(schema.cohortMember.cohortId, cohortId));
    await db.delete(schema.cohort).where(eq(schema.cohort.id, cohortId));
    await db.delete(schema.groupmember).where(inArray(schema.groupmember.profileId, userIds));
    await db.delete(schema.course).where(eq(schema.course.id, courseId));
    await db.delete(schema.group).where(eq(schema.group.organizationId, organizationId));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, organizationId));
  });

  it('adds an existing student from the cohort page into the cohort', async () => {
    const student = await createPerson('existing', ROLE.STUDENT);

    await assignAudienceToCourses(organizationId, {
      profileIds: [student.id],
      cohortIds: [cohortId],
      sendEmail: false
    });

    await expectInCohortAndListed(student.id);
  });

  it('adds a student invited by email into the cohort', async () => {
    const student = await createPerson('emailed', null);

    await importAudienceMembers(
      organizationId,
      {
        recipientCsv: `email\n${student.email}`,
        cohortIds: [cohortId],
        allCourses: false,
        allCohorts: false,
        allPaths: false,
        sendEmail: false
      },
      teacherId
    );

    await expectInCohortAndListed(student.id);
  });

  it('adds a student who opens the cohort join link into the cohort', async () => {
    const student = await createPerson('joiner', ROLE.STUDENT);
    const context = { cohort: { id: cohortId }, invite: { roleId: ROLE.STUDENT } };

    await db.transaction((tx) =>
      INVITE_LINK_HANDLERS.COHORT.enrollMembership(tx, context as never, student.id, student.email)
    );

    await expectInCohortAndListed(student.id);
  });

  it('adds a student who accepts an academy invite with the cohort into the cohort', async () => {
    const student = await createPerson('invited', null);
    const [invite] = await db
      .insert(schema.organizationInvite)
      .values({
        organizationId,
        roleId: ROLE.STUDENT,
        email: student.email,
        tokenHash: randomUUID(),
        createdByProfileId: teacherId,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        metadata: { cohortIds: [cohortId] }
      })
      .returning();

    await acceptOrganizationInviteById(invite.id, { id: student.id, email: student.email } as never);

    await expectInCohortAndListed(student.id);
  });

  it('counts a cohort member who gets course access back as assigned', async () => {
    const student = await createPerson('restored', ROLE.STUDENT);
    const assignment = { profileIds: [student.id], cohortIds: [cohortId], sendEmail: false };
    await assignAudienceToCourses(organizationId, assignment);
    await db.delete(schema.groupmember).where(eq(schema.groupmember.profileId, student.id));

    const restored = await assignAudienceToCourses(organizationId, assignment);
    const repeated = await assignAudienceToCourses(organizationId, assignment);

    expect(restored).toMatchObject({ assigned: 1, alreadyEnrolled: 0 });
    expect(repeated).toMatchObject({ assigned: 0, alreadyEnrolled: 1 });
    await expectInCohortAndListed(student.id);
  });

  it('lists a cohort course to a student only while they can open it', async () => {
    const student = await createPerson('unlisted', ROLE.STUDENT);
    await assignAudienceToCourses(organizationId, {
      profileIds: [student.id],
      cohortIds: [cohortId],
      sendEmail: false
    });
    const whileEnrolled = await listCohortCourses(cohortId, student.id);

    await db.delete(schema.groupmember).where(eq(schema.groupmember.profileId, student.id));
    const afterRemoval = await listCohortCourses(cohortId, student.id);
    const teacherView = await listCohortCourses(cohortId, teacherId);

    expect(whileEnrolled.map((link) => link.courseId)).toEqual([courseId]);
    expect(afterRemoval).toEqual([]);
    expect(teacherView.map((link) => link.courseId)).toEqual([courseId]);
  });

  it('hides the course from My Learning while the cohort is closed', async () => {
    const student = await createPerson('closed', ROLE.STUDENT);
    await assignAudienceToCourses(organizationId, {
      profileIds: [student.id],
      cohortIds: [cohortId],
      sendEmail: false
    });

    await db.update(schema.cohort).set({ status: 'INACTIVE' }).where(eq(schema.cohort.id, cohortId));
    const whileClosed = await getEnrolledCourses({ orgId: organizationId, profileId: student.id });
    await db.update(schema.cohort).set({ status: 'ACTIVE' }).where(eq(schema.cohort.id, cohortId));

    expect(whileClosed).toEqual([]);
  });

  it('lists a course once for a student enrolled in both Direct and a cohort', async () => {
    const student = await createPerson('both', ROLE.STUDENT);
    await assignAudienceToCourses(organizationId, {
      profileIds: [student.id],
      courseIds: [courseId],
      cohortIds: [cohortId],
      sendEmail: false
    });

    expect(await enrolledGroupIds(student.id)).toHaveLength(2);
    const courses = await getEnrolledCourses({ orgId: organizationId, profileId: student.id });
    expect(courses.map((course) => course.id)).toEqual([courseId]);
  });

  it("keeps a removed student's enrollment and progress, and gives access back when they are re-added", async () => {
    const student = await createPerson('removed', ROLE.STUDENT);
    await assignAudienceToCourses(organizationId, {
      profileIds: [student.id],
      cohortIds: [cohortId],
      sendEmail: false
    });
    const [enrollmentBefore] = await db
      .select({ id: schema.groupmember.id })
      .from(schema.groupmember)
      .where(eq(schema.groupmember.profileId, student.id));
    const [cohortMember] = await db
      .select({ id: schema.cohortMember.id })
      .from(schema.cohortMember)
      .where(and(eq(schema.cohortMember.cohortId, cohortId), eq(schema.cohortMember.profileId, student.id)));

    await removeCohortMemberService(cohortId, cohortMember.id);

    expect(await enrolledGroupIds(student.id)).toEqual([await cohortGroupId()]);
    const grants = await db
      .select({ revokedAt: schema.courseEnrollmentGrant.revokedAt })
      .from(schema.courseEnrollmentGrant)
      .where(eq(schema.courseEnrollmentGrant.profileId, student.id));
    expect(grants.length).toBeGreaterThan(0);
    expect(grants.every((grant) => grant.revokedAt !== null)).toBe(true);
    expect(await isUserCourseMemberOrOrgAdmin(courseId, student.id)).toBe(false);

    await assignAudienceToCourses(organizationId, {
      profileIds: [student.id],
      cohortIds: [cohortId],
      sendEmail: false
    });

    await expectInCohortAndListed(student.id);
    expect(await isUserCourseMemberOrOrgAdmin(courseId, student.id)).toBe(true);
    const [enrollmentAfter] = await db
      .select({ id: schema.groupmember.id })
      .from(schema.groupmember)
      .where(eq(schema.groupmember.profileId, student.id));
    expect(enrollmentAfter.id).toBe(enrollmentBefore.id);
  });
});

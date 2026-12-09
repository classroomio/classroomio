import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import { getEnrolledCourses } from '@cio/db/queries/course';
import { getEnrolled } from '@cio/db/queries/enrolled';
import { isUserCourseMemberOrOrgAdmin } from '@cio/db/queries/group';
import * as schema from '@cio/db/schema';
import { getCourse } from '@cio/core/services/course/course';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('enrolled course lists only hold courses the learner can open (database)', () => {
  const orgId = randomUUID();
  const siteName = `enrolled-open-${orgId.slice(0, 8)}`;
  const profileIds: string[] = [];
  const groupIds: string[] = [];
  const courseIds: string[] = [];
  let studentId = '';
  let tutorId = '';
  let publishedCourseId = '';
  let unpublishedCourseId = '';
  let revokedCourseId = '';
  let preLedgerCourseId = '';

  const createProfile = async (label: string, roleId: number) => {
    const email = `${label}-${siteName}@enrolled-open.test`;
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db
      .insert(schema.profile)
      .values({ id: userRow.id, fullname: label, username: `${label}-${siteName}`, email });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: userRow.id, roleId, verified: true, status: 'ACTIVE' });
    profileIds.push(userRow.id);

    return userRow.id;
  };

  const createCourse = async (title: string, isPublished: boolean) => {
    const [group] = await db.insert(schema.group).values({ name: title, organizationId: orgId }).returning();
    groupIds.push(group.id);
    const slug = `${siteName}-${title.toLowerCase().replace(/\s+/g, '-')}`;
    const [course] = await db
      .insert(schema.course)
      .values({ title, description: '', groupId: group.id, slug, isPublished, status: 'ACTIVE' })
      .returning();
    courseIds.push(course.id);

    return course;
  };

  const enroll = async (
    course: { id: string; groupId: string | null },
    profileId: string,
    roleId: number,
    grant: { revokedAt?: string } = {}
  ) => {
    const [member] = await db
      .insert(schema.groupmember)
      .values({ groupId: course.groupId!, profileId, roleId })
      .returning();
    await db.insert(schema.courseEnrollmentGrant).values({
      groupmemberId: member.id,
      courseId: course.id,
      profileId,
      source: 'IMPORT',
      revokedAt: grant.revokedAt ?? null
    });
  };

  const expectCourseOpens = async (courseId: string, profileId: string) => {
    expect(await isUserCourseMemberOrOrgAdmin(courseId, profileId)).toBe(true);
    await expect(getCourse(courseId, undefined, profileId)).resolves.toMatchObject({ id: courseId });
  };

  const listedCourseIds = async (profileId: string) => {
    const nonPathOnly = await getEnrolledCourses({ orgId, profileId, nonPathOnly: true });
    const legacy = await getEnrolledCourses({ orgId, profileId });
    const feed = await getEnrolled({ orgId, profileId, page: 1, limit: 50 });
    const feedCourseIds = feed.items.filter((item) => item.kind === 'course').map((item) => item.data.id);

    return {
      nonPathOnly: nonPathOnly.map((course) => course.id),
      legacy: legacy.map((course) => course.id),
      feed: feedCourseIds
    };
  };

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
    await db.insert(schema.organization).values({ id: orgId, name: `Enrolled open ${siteName}`, siteName });

    studentId = await createProfile('student', ROLE.STUDENT);
    tutorId = await createProfile('tutor', ROLE.TUTOR);

    const publishedCourse = await createCourse('Published course', true);
    const unpublishedCourse = await createCourse('Unpublished course', false);
    const revokedCourse = await createCourse('Revoked course', true);
    const preLedgerCourse = await createCourse('Pre-ledger course', true);
    publishedCourseId = publishedCourse.id;
    unpublishedCourseId = unpublishedCourse.id;
    revokedCourseId = revokedCourse.id;
    preLedgerCourseId = preLedgerCourse.id;

    await enroll(publishedCourse, studentId, ROLE.STUDENT);
    await enroll(unpublishedCourse, studentId, ROLE.STUDENT);
    await enroll(unpublishedCourse, tutorId, ROLE.TUTOR);
    await enroll(revokedCourse, studentId, ROLE.STUDENT, { revokedAt: new Date().toISOString() });
    await db
      .insert(schema.groupmember)
      .values({ groupId: preLedgerCourse.groupId!, profileId: studentId, roleId: ROLE.STUDENT });
  });

  afterAll(async () => {
    await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
    await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    await db.delete(schema.profile).where(inArray(schema.profile.id, profileIds));
    await db.delete(schema.user).where(inArray(schema.user.id, profileIds));
  });

  it('refuses a student an unpublished course and a course whose grants were revoked', async () => {
    await expect(getCourse(unpublishedCourseId, undefined, studentId)).rejects.toMatchObject({ statusCode: 404 });
    expect(await isUserCourseMemberOrOrgAdmin(revokedCourseId, studentId)).toBe(false);
  });

  it('leaves courses the student cannot open out of every enrolled list', async () => {
    const listed = await listedCourseIds(studentId);

    expect(listed.nonPathOnly).toEqual([publishedCourseId]);
    expect(listed.legacy.sort()).toEqual([publishedCourseId, preLedgerCourseId].sort());
    expect(listed.feed).toEqual([publishedCourseId]);
  });

  it('opens every course an enrolled list returns to the student', async () => {
    const listed = await listedCourseIds(studentId);
    const uniqueIds = [...new Set([...listed.nonPathOnly, ...listed.legacy, ...listed.feed])];

    expect(uniqueIds).not.toHaveLength(0);
    for (const courseId of uniqueIds) {
      await expectCourseOpens(courseId, studentId);
    }
  });

  it('keeps an unpublished course listed for its tutor, who can still open it', async () => {
    const listed = await listedCourseIds(tutorId);

    expect(listed.legacy).toContain(unpublishedCourseId);
    expect(listed.nonPathOnly).toContain(unpublishedCourseId);
    await expectCourseOpens(unpublishedCourseId, tutorId);
  });

  it('still returns every enrollment when staff read the student record', async () => {
    const courses = await getEnrolledCourses({ orgId, profileId: studentId, includeUnopenable: true });
    const ids = courses.map((course) => course.id).sort();

    expect(ids).toEqual([publishedCourseId, unpublishedCourseId, revokedCourseId, preLedgerCourseId].sort());
  });

  it('lists the course again once it is published', async () => {
    await db.update(schema.course).set({ isPublished: true }).where(eq(schema.course.id, unpublishedCourseId));

    const listed = await listedCourseIds(studentId);

    expect(listed.nonPathOnly.sort()).toEqual([publishedCourseId, unpublishedCourseId].sort());
    await db.update(schema.course).set({ isPublished: false }).where(eq(schema.course.id, unpublishedCourseId));
  });
});

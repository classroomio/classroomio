import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import { getEnrolledCourses, searchLmsCourses } from '@cio/db/queries/course';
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
  const programIds: string[] = [];
  const pathIds: string[] = [];
  let studentId = '';
  let tutorId = '';
  let publishedCourseId = '';
  let unpublishedCourseId = '';
  let unpublishedGroupId = '';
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
    unpublishedGroupId = unpublishedCourse.groupId!;
    revokedCourseId = revokedCourse.id;
    preLedgerCourseId = preLedgerCourse.id;

    await enroll(publishedCourse, studentId, ROLE.STUDENT);
    await enroll(unpublishedCourse, studentId, ROLE.STUDENT);
    await enroll(unpublishedCourse, tutorId, ROLE.TUTOR);
    const revokedAt = new Date().toISOString();
    await enroll(revokedCourse, studentId, ROLE.STUDENT, { revokedAt });
    await db
      .insert(schema.groupmember)
      .values({ groupId: preLedgerCourse.groupId!, profileId: studentId, roleId: ROLE.STUDENT });
  });

  afterAll(async () => {
    if (pathIds.length > 0) {
      await db
        .delete(schema.courseEnrollmentGrant)
        .where(inArray(schema.courseEnrollmentGrant.learningPathId, pathIds));
      await db.delete(schema.learningPathMember).where(inArray(schema.learningPathMember.learningPathId, pathIds));
      await db.delete(schema.learningPathCourse).where(inArray(schema.learningPathCourse.learningPathId, pathIds));
      await db.delete(schema.learningPath).where(inArray(schema.learningPath.id, pathIds));
    }
    if (programIds.length > 0) {
      await db.delete(schema.programMember).where(inArray(schema.programMember.programId, programIds));
      await db.delete(schema.programCourse).where(inArray(schema.programCourse.programId, programIds));
      await db.delete(schema.program).where(inArray(schema.program.id, programIds));
    }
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

  it('keeps an unpublished course listed for a program tutor who is not on the course, not for a program or course student', async () => {
    const programTutorId = await createProfile('program-tutor', ROLE.TUTOR);
    const programStudentId = await createProfile('program-student', ROLE.STUDENT);
    const enrolledProgramTutorId = await createProfile('enrolled-program-tutor', ROLE.TUTOR);
    const [program] = await db
      .insert(schema.program)
      .values({ organizationId: orgId, name: `Program ${siteName}` })
      .returning();
    programIds.push(program.id);
    await db.insert(schema.programCourse).values({ programId: program.id, courseId: unpublishedCourseId });
    await db.insert(schema.programMember).values([
      { programId: program.id, profileId: programTutorId, roleId: ROLE.TUTOR },
      { programId: program.id, profileId: programStudentId, roleId: ROLE.STUDENT },
      { programId: program.id, profileId: enrolledProgramTutorId, roleId: ROLE.TUTOR }
    ]);
    await enroll({ id: unpublishedCourseId, groupId: unpublishedGroupId }, enrolledProgramTutorId, ROLE.STUDENT);

    const tutorCourses = await getEnrolledCourses({ orgId, profileId: programTutorId });
    const studentCourses = await getEnrolledCourses({ orgId, profileId: programStudentId });
    const enrolledTutorCourses = await getEnrolledCourses({ orgId, profileId: enrolledProgramTutorId });

    expect(tutorCourses.map((course) => course.id)).toContain(unpublishedCourseId);
    expect(studentCourses.map((course) => course.id)).not.toContain(unpublishedCourseId);
    expect(enrolledTutorCourses.map((course) => course.id)).not.toContain(unpublishedCourseId);
    await expect(getCourse(unpublishedCourseId, undefined, enrolledProgramTutorId)).rejects.toMatchObject({
      statusCode: 404
    });
  });

  it('lists a course held only through an unpublished path for an org admin, not for a student', async () => {
    const pathCourse = await createCourse('Draft path course', true);
    const [path] = await db
      .insert(schema.learningPath)
      .values({
        publicId: randomUUID().replace(/-/g, '').slice(0, 8),
        organizationId: orgId,
        name: `Draft path ${siteName}`,
        description: '',
        sequentialUnlock: false,
        isPublished: false
      })
      .returning();
    pathIds.push(path.id);
    await db.insert(schema.learningPathCourse).values({ learningPathId: path.id, courseId: pathCourse.id, order: 0 });

    const joinDraftPath = async (profileId: string) => {
      const [member] = await db
        .insert(schema.groupmember)
        .values({ groupId: pathCourse.groupId!, profileId, roleId: ROLE.STUDENT })
        .returning();
      await db.insert(schema.learningPathMember).values({ learningPathId: path.id, profileId, roleId: ROLE.STUDENT });
      await db.insert(schema.courseEnrollmentGrant).values({
        groupmemberId: member.id,
        courseId: pathCourse.id,
        profileId,
        source: 'LEARNING_PATH',
        learningPathId: path.id
      });
    };

    const pathStudentId = await createProfile('path-student', ROLE.STUDENT);
    const pathAdminId = await createProfile('path-admin', ROLE.ADMIN);
    await joinDraftPath(pathStudentId);
    await joinDraftPath(pathAdminId);

    const adminCourses = await getEnrolledCourses({ orgId, profileId: pathAdminId });
    const studentCourses = await getEnrolledCourses({ orgId, profileId: pathStudentId });
    const adminSearch = await searchLmsCourses(orgId, pathAdminId, 'Draft path', 20);
    const studentSearch = await searchLmsCourses(orgId, pathStudentId, 'Draft path', 20);

    expect(adminCourses.map((course) => course.id)).toContain(pathCourse.id);
    expect(studentCourses.map((course) => course.id)).not.toContain(pathCourse.id);
    expect(adminSearch.map((course) => course.id)).toEqual([pathCourse.id]);
    expect(studentSearch).toEqual([]);
    await expectCourseOpens(pathCourse.id, pathAdminId);
  });

  it('names the published path a course is reached through, and no path once the learner holds it directly', async () => {
    const pathCourse = await createCourse('Published path course', true);
    const publicId = randomUUID().replace(/-/g, '').slice(0, 8);
    const [path] = await db
      .insert(schema.learningPath)
      .values({
        publicId,
        organizationId: orgId,
        name: `Published path ${siteName}`,
        description: '',
        sequentialUnlock: false,
        isPublished: true
      })
      .returning();
    pathIds.push(path.id);
    await db.insert(schema.learningPathCourse).values({ learningPathId: path.id, courseId: pathCourse.id, order: 0 });

    const learnerId = await createProfile('path-learner', ROLE.STUDENT);
    const [member] = await db
      .insert(schema.groupmember)
      .values({ groupId: pathCourse.groupId!, profileId: learnerId, roleId: ROLE.STUDENT })
      .returning();
    await db
      .insert(schema.learningPathMember)
      .values({ learningPathId: path.id, profileId: learnerId, roleId: ROLE.STUDENT });
    await db.insert(schema.courseEnrollmentGrant).values({
      groupmemberId: member.id,
      courseId: pathCourse.id,
      profileId: learnerId,
      source: 'LEARNING_PATH',
      learningPathId: path.id
    });

    const throughPath = await getEnrolledCourses({ orgId, profileId: learnerId });
    expect(throughPath.find((course) => course.id === pathCourse.id)?.pathPublicId).toBe(publicId);

    await db.insert(schema.courseEnrollmentGrant).values({
      groupmemberId: member.id,
      courseId: pathCourse.id,
      profileId: learnerId,
      source: 'ADMIN_ADD'
    });

    const direct = await getEnrolledCourses({ orgId, profileId: learnerId });
    expect(direct.find((course) => course.id === pathCourse.id)?.pathPublicId).toBeNull();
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

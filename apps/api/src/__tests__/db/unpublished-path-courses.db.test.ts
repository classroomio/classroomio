import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import { getEnrolledCourses, searchLmsCourses } from '@cio/db/queries/course';
import { getEnrolled } from '@cio/db/queries/enrolled';
import * as schema from '@cio/db/schema';
import { getCourse } from '@cio/core/services/course/course';
import { ContentType, ROLE } from '@cio/utils/constants';
import { fetchCommunityQuestions } from '@api/services/community';
import {
  assertEnrolledStudentContentAccess,
  assertEnrolledStudentCourseAccess,
  canProfileReachPublishedCourse
} from '@api/services/course/access';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('a course reached only through an unpublished learning path (database)', () => {
  const orgId = randomUUID();
  const siteName = `draft-path-${orgId.slice(0, 8)}`;
  const profileIds: string[] = [];
  let groupId = '';
  let courseId = '';
  let lessonId = '';
  let pathId = '';
  let pathOnlyStudentId = '';
  let directStudentId = '';
  let tutorId = '';
  let revokedStudentId = '';
  let programStudentId = '';
  let orgAdminStudentId = '';
  let orgTutorStudentId = '';

  const createProfile = async (label: string, roleId: number) => {
    const email = `${label}-${siteName}@draft-path.test`;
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

  const joinCourse = async (profileId: string, roleId: number) => {
    const [member] = await db.insert(schema.groupmember).values({ groupId, profileId, roleId }).returning();

    return member.id;
  };

  const joinDraftPath = async (profileId: string) => {
    const groupmemberId = await joinCourse(profileId, ROLE.STUDENT);
    await db.insert(schema.learningPathMember).values({ learningPathId: pathId, profileId, roleId: ROLE.STUDENT });
    await db
      .insert(schema.courseEnrollmentGrant)
      .values({ groupmemberId, courseId, profileId, source: 'LEARNING_PATH', learningPathId: pathId });

    return groupmemberId;
  };

  const setPathPublished = async (isPublished: boolean) => {
    await db.update(schema.learningPath).set({ isPublished }).where(eq(schema.learningPath.id, pathId));
  };

  const listedFor = async (profileId: string) => {
    const legacy = await getEnrolledCourses({ orgId, profileId });
    const nonPathOnly = await getEnrolledCourses({ orgId, profileId, nonPathOnly: true });
    const feed = await getEnrolled({ orgId, profileId, page: 1, limit: 50 });

    return {
      legacy: legacy.map((course) => course.id),
      nonPathOnly: nonPathOnly.map((course) => course.id),
      feedCourses: feed.items.filter((item) => item.kind === 'course').map((item) => item.data.id),
      feedPaths: feed.items.filter((item) => item.kind === 'learning_path').map((item) => item.data.id)
    };
  };

  const searchedFor = async (profileId: string) => {
    const results = await searchLmsCourses(orgId, profileId, 'Path course', 10);

    return results.map((course) => course.id);
  };

  const openContent = (profileId: string) =>
    assertEnrolledStudentContentAccess({ courseId, profileId, contentId: lessonId, type: ContentType.Lesson });

  const openCourse = (profileId: string) => assertEnrolledStudentCourseAccess({ courseId, profileId });

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'admin' },
        { id: ROLE.TUTOR, type: 'tutor' },
        { id: ROLE.STUDENT, type: 'student' }
      ])
      .onConflictDoNothing();
    await db.insert(schema.organization).values({ id: orgId, name: `Draft path ${siteName}`, siteName });

    const [group] = await db.insert(schema.group).values({ name: 'Path course', organizationId: orgId }).returning();
    groupId = group.id;
    const [course] = await db
      .insert(schema.course)
      .values({ title: 'Path course', description: '', groupId, slug: siteName, isPublished: true, status: 'ACTIVE' })
      .returning();
    courseId = course.id;
    const [lesson] = await db
      .insert(schema.lesson)
      .values({ courseId, title: 'Path lesson', slug: `${siteName}-lesson`, order: 1 })
      .returning();
    lessonId = lesson.id;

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
    pathId = path.id;
    await db.insert(schema.learningPathCourse).values({ learningPathId: pathId, courseId, order: 0 });

    pathOnlyStudentId = await createProfile('path-only', ROLE.STUDENT);
    await joinDraftPath(pathOnlyStudentId);

    directStudentId = await createProfile('direct', ROLE.STUDENT);
    const directMemberId = await joinDraftPath(directStudentId);
    await db
      .insert(schema.courseEnrollmentGrant)
      .values({ groupmemberId: directMemberId, courseId, profileId: directStudentId, source: 'IMPORT' });

    tutorId = await createProfile('tutor', ROLE.TUTOR);
    await joinCourse(tutorId, ROLE.TUTOR);

    revokedStudentId = await createProfile('revoked', ROLE.STUDENT);
    const revokedMemberId = await joinCourse(revokedStudentId, ROLE.STUDENT);
    const revokedAt = new Date().toISOString();
    await db.insert(schema.courseEnrollmentGrant).values({
      groupmemberId: revokedMemberId,
      courseId,
      profileId: revokedStudentId,
      source: 'IMPORT',
      revokedAt
    });

    programStudentId = await createProfile('program', ROLE.STUDENT);
    await joinDraftPath(programStudentId);
    const [program] = await db
      .insert(schema.program)
      .values({ organizationId: orgId, name: `Program ${siteName}` })
      .returning();
    await db.insert(schema.programCourse).values({ programId: program.id, courseId });
    await db
      .insert(schema.programMember)
      .values({ programId: program.id, profileId: programStudentId, roleId: ROLE.STUDENT });

    orgAdminStudentId = await createProfile('admin-student', ROLE.ADMIN);
    await joinDraftPath(orgAdminStudentId);

    orgTutorStudentId = await createProfile('tutor-student', ROLE.TUTOR);
    await joinDraftPath(orgTutorStudentId);

    await db
      .insert(schema.communityQuestion)
      .values({ title: 'Path question', body: '', organizationId: orgId, courseId, slug: `${siteName}-question` });
  });

  afterAll(async () => {
    await db.delete(schema.courseEnrollmentGrant).where(eq(schema.courseEnrollmentGrant.courseId, courseId));
    if (pathId) {
      const pathMembers = db
        .select({ id: schema.learningPathMember.id })
        .from(schema.learningPathMember)
        .where(eq(schema.learningPathMember.learningPathId, pathId));
      await db
        .delete(schema.learningPathMemberCourse)
        .where(inArray(schema.learningPathMemberCourse.learningPathMemberId, pathMembers));
      await db.delete(schema.learningPathMember).where(eq(schema.learningPathMember.learningPathId, pathId));
      await db.delete(schema.learningPathCourse).where(eq(schema.learningPathCourse.learningPathId, pathId));
      await db.delete(schema.learningPath).where(eq(schema.learningPath.id, pathId));
    }
    await db.delete(schema.communityQuestion).where(eq(schema.communityQuestion.organizationId, orgId));
    await db.delete(schema.lesson).where(eq(schema.lesson.courseId, courseId));
    await db.delete(schema.course).where(eq(schema.course.id, courseId));
    await db.delete(schema.groupmember).where(eq(schema.groupmember.groupId, groupId));
    await db.delete(schema.group).where(eq(schema.group.id, groupId));
    await db.delete(schema.program).where(eq(schema.program.organizationId, orgId));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    await db.delete(schema.profile).where(inArray(schema.profile.id, profileIds));
    await db.delete(schema.user).where(inArray(schema.user.id, profileIds));
  });

  it('leaves the path and its course out of every enrolled list of a path-only student', async () => {
    const listed = await listedFor(pathOnlyStudentId);

    expect(listed).toEqual({ legacy: [], nonPathOnly: [], feedCourses: [], feedPaths: [] });
  });

  it('still returns the course when staff read the student record', async () => {
    const courses = await getEnrolledCourses({ orgId, profileId: pathOnlyStudentId, includeUnopenable: true });

    expect(courses.map((course) => course.id)).toEqual([courseId]);
  });

  it('refuses a path-only student the course page, its content and its community', async () => {
    await expect(getCourse(courseId, undefined, pathOnlyStudentId)).rejects.toMatchObject({ statusCode: 404 });
    await expect(openContent(pathOnlyStudentId)).rejects.toMatchObject({ statusCode: 404 });
    await expect(openCourse(pathOnlyStudentId)).rejects.toMatchObject({ statusCode: 404 });
    expect(await canProfileReachPublishedCourse(courseId, pathOnlyStudentId)).toBe(false);
  });

  it('opens the course to a path student who also reaches it through a program', async () => {
    await expect(getCourse(courseId, undefined, programStudentId)).resolves.toMatchObject({ id: courseId });
    await expect(openContent(programStudentId)).resolves.toBeUndefined();
    await expect(openCourse(programStudentId)).resolves.toBeUndefined();
    expect(await canProfileReachPublishedCourse(courseId, programStudentId)).toBe(true);
  });

  it('opens the course to an org admin enrolled as a student of the path', async () => {
    await expect(getCourse(courseId, undefined, orgAdminStudentId)).resolves.toMatchObject({ id: courseId });
    await expect(openContent(orgAdminStudentId)).resolves.toBeUndefined();
    await expect(openCourse(orgAdminStudentId)).resolves.toBeUndefined();
    expect(await canProfileReachPublishedCourse(courseId, orgAdminStudentId)).toBe(true);
  });

  it("leaves the course out of a path-only student's search", async () => {
    expect(await searchedFor(pathOnlyStudentId)).toEqual([]);
  });

  it('leaves the course out of the search of a student whose enrollment was revoked', async () => {
    expect(await searchedFor(revokedStudentId)).toEqual([]);
  });

  it('keeps the course as its own card for a student who also holds it directly', async () => {
    const listed = await listedFor(directStudentId);

    expect(listed).toEqual({
      legacy: [courseId],
      nonPathOnly: [courseId],
      feedCourses: [courseId],
      feedPaths: []
    });
    await expect(getCourse(courseId, undefined, directStudentId)).resolves.toMatchObject({ id: courseId });
    await expect(openContent(directStudentId)).resolves.toBeUndefined();
    expect(await canProfileReachPublishedCourse(courseId, directStudentId)).toBe(true);
    expect(await searchedFor(directStudentId)).toEqual([courseId]);
  });

  it('opens the course to its tutor', async () => {
    await expect(getCourse(courseId, undefined, tutorId)).resolves.toMatchObject({ id: courseId });
    await expect(openContent(tutorId)).resolves.toBeUndefined();
    expect(await canProfileReachPublishedCourse(courseId, tutorId)).toBe(true);
    expect(await searchedFor(tutorId)).toEqual([courseId]);
  });

  it('keeps an unpublished course open to an org admin holding a student row, and closed to its students', async () => {
    await db.update(schema.course).set({ isPublished: false }).where(eq(schema.course.id, courseId));

    try {
      await expect(openCourse(orgAdminStudentId)).resolves.toBeUndefined();
      await expect(openCourse(directStudentId)).rejects.toMatchObject({ statusCode: 404 });
    } finally {
      await db.update(schema.course).set({ isPublished: true }).where(eq(schema.course.id, courseId));
    }
  });

  it("leaves the course's Community questions out for an org tutor who reaches it only through the path", async () => {
    const tutorStudentQuestions = await fetchCommunityQuestions(orgId, orgTutorStudentId, ROLE.TUTOR);
    const courseTutorQuestions = await fetchCommunityQuestions(orgId, tutorId, ROLE.TUTOR);

    expect(tutorStudentQuestions).toEqual([]);
    expect(courseTutorQuestions.map((question) => question.title)).toEqual(['Path question']);
  });

  it('opens the path and its course to the student once the path is published', async () => {
    await setPathPublished(true);

    try {
      const listed = await listedFor(pathOnlyStudentId);

      expect(listed.legacy).toEqual([courseId]);
      expect(listed.feedPaths).toEqual([pathId]);
      expect(listed.feedCourses).toEqual([]);
      await expect(getCourse(courseId, undefined, pathOnlyStudentId)).resolves.toMatchObject({ id: courseId });
      await expect(openContent(pathOnlyStudentId)).resolves.toBeUndefined();
      expect(await canProfileReachPublishedCourse(courseId, pathOnlyStudentId)).toBe(true);
      expect(await searchedFor(pathOnlyStudentId)).toEqual([courseId]);
    } finally {
      await setPathPublished(false);
    }
  });
});

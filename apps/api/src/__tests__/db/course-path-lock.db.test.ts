import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { getCourse } from '@cio/core/services/course/course';
import { getCoursePathLockForStudent } from '@cio/core/services/learning-path/course-lock';
import { getPathJourney, getPathsContainingCourseForMember } from '@cio/db/queries/learning-path';
import { syncCourseProgressInLearningPaths } from '@cio/core/services/learning-path/progress-sync';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

type CourseFixture = { id: string; groupId: string; title: string; lessonId: string };

describe.skipIf(!shouldRun)('a learning path locks its later courses at the plain course URL (database)', () => {
  const orgId = randomUUID();
  const siteName = `path-lock-${orgId.slice(0, 8)}`;
  const profileIds: string[] = [];
  const groupIds: string[] = [];
  const courseIds: string[] = [];
  const pathIds: string[] = [];
  let pathId = '';
  let pathName = '';
  let firstCourse: CourseFixture;
  let secondCourse: CourseFixture;

  const createCourse = async (title: string): Promise<CourseFixture> => {
    const [group] = await db.insert(schema.group).values({ name: title, organizationId: orgId }).returning();
    groupIds.push(group.id);
    const slug = `${siteName}-${title.toLowerCase().replace(/\s+/g, '-')}`;
    const [course] = await db
      .insert(schema.course)
      .values({ title, description: '', groupId: group.id, slug, isPublished: true, status: 'ACTIVE' })
      .returning();
    courseIds.push(course.id);
    const [lesson] = await db
      .insert(schema.lesson)
      .values({ courseId: course.id, title: `${title} lesson`, slug: `${slug}-lesson`, order: 1 })
      .returning();

    return { id: course.id, groupId: group.id, title, lessonId: lesson.id };
  };

  const createStudent = async (label: string) => {
    const email = `${label}-${siteName}@path-lock.test`;
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db
      .insert(schema.profile)
      .values({ id: userRow.id, fullname: label, username: `${label}-${siteName}`, email });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: orgId, profileId: userRow.id, roleId: ROLE.STUDENT, verified: true, status: 'ACTIVE' });
    profileIds.push(userRow.id);

    return userRow.id;
  };

  const grantCourse = async (
    course: CourseFixture,
    profileId: string,
    source: 'LEARNING_PATH' | 'IMPORT',
    grantPathId = pathId
  ) => {
    await db
      .insert(schema.groupmember)
      .values({ groupId: course.groupId, profileId, roleId: ROLE.STUDENT })
      .onConflictDoNothing();
    const [member] = await db
      .select({ id: schema.groupmember.id })
      .from(schema.groupmember)
      .where(and(eq(schema.groupmember.groupId, course.groupId), eq(schema.groupmember.profileId, profileId)));
    await db.insert(schema.courseEnrollmentGrant).values({
      groupmemberId: member.id,
      courseId: course.id,
      profileId,
      source,
      learningPathId: source === 'LEARNING_PATH' ? grantPathId : null
    });
  };

  const createPath = async (name: string, isPublished: boolean) => {
    const [path] = await db
      .insert(schema.learningPath)
      .values({
        publicId: randomUUID().replace(/-/g, '').slice(0, 8),
        organizationId: orgId,
        name,
        description: '',
        sequentialUnlock: true,
        isPublished
      })
      .returning();
    pathIds.push(path.id);
    await db.insert(schema.learningPathCourse).values([
      { learningPathId: path.id, courseId: firstCourse.id, order: 0 },
      { learningPathId: path.id, courseId: secondCourse.id, order: 1 }
    ]);

    return path.id;
  };

  const joinPath = async (profileId: string, memberPathId = pathId) => {
    await db
      .insert(schema.learningPathMember)
      .values({ learningPathId: memberPathId, profileId, roleId: ROLE.STUDENT });
    await grantCourse(firstCourse, profileId, 'LEARNING_PATH', memberPathId);
    await grantCourse(secondCourse, profileId, 'LEARNING_PATH', memberPathId);
  };

  const contentLocks = async (courseId: string, profileId: string) => {
    const course = await getCourse(courseId, undefined, profileId);
    const items = [...course.content.items, ...course.content.sections.flatMap((section) => section.items)];

    return {
      pathLock: course.pathLock,
      items: items.map((item) => ({ accessible: item.accessible, lockReason: item.lockReason ?? null }))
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
    await db.insert(schema.organization).values({ id: orgId, name: `Path lock ${siteName}`, siteName });

    firstCourse = await createCourse('First course');
    secondCourse = await createCourse('Second course');

    pathName = `Path lock ${siteName}`;
    pathId = await createPath(pathName, true);
  });

  afterAll(async () => {
    await db.delete(schema.lessonCompletion).where(inArray(schema.lessonCompletion.profileId, profileIds));
    await db.delete(schema.courseEnrollmentGrant).where(inArray(schema.courseEnrollmentGrant.courseId, courseIds));
    if (pathIds.length > 0) {
      const pathMembers = db
        .select({ id: schema.learningPathMember.id })
        .from(schema.learningPathMember)
        .where(inArray(schema.learningPathMember.learningPathId, pathIds));
      await db
        .delete(schema.learningPathMemberCourse)
        .where(inArray(schema.learningPathMemberCourse.learningPathMemberId, pathMembers));
      await db.delete(schema.learningPathMember).where(inArray(schema.learningPathMember.learningPathId, pathIds));
      await db.delete(schema.learningPathCourse).where(inArray(schema.learningPathCourse.learningPathId, pathIds));
      await db.delete(schema.learningPath).where(inArray(schema.learningPath.id, pathIds));
    }
    await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
    await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
    await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    await db.delete(schema.profile).where(inArray(schema.profile.id, profileIds));
    await db.delete(schema.user).where(inArray(schema.user.id, profileIds));
  });

  it('returns the path and the earlier course to finish, and locks every item of the later course', async () => {
    const studentId = await createStudent('locked');
    await joinPath(studentId);

    const lock = await getCoursePathLockForStudent(secondCourse.id, studentId);
    const second = await contentLocks(secondCourse.id, studentId);
    const first = await contentLocks(firstCourse.id, studentId);

    expect(lock).toEqual({
      pathId,
      pathPublicId: expect.any(String),
      pathName,
      blockingCourseId: firstCourse.id,
      blockingCourseTitle: firstCourse.title
    });
    expect(second.pathLock).toEqual(lock);
    expect(second.items).toEqual([{ accessible: false, lockReason: 'path_locked' }]);
    expect(first.pathLock).toBeNull();
    expect(first.items).toEqual([{ accessible: true, lockReason: null }]);
  });

  it('opens the later course once the learner finishes the earlier one', async () => {
    const studentId = await createStudent('finished');
    await joinPath(studentId);
    await db
      .insert(schema.lessonCompletion)
      .values({ lessonId: firstCourse.lessonId, profileId: studentId, isComplete: true });
    const completedAt = new Date().toISOString();
    await db
      .update(schema.groupmember)
      .set({ completedAt })
      .where(and(eq(schema.groupmember.groupId, firstCourse.groupId), eq(schema.groupmember.profileId, studentId)));

    const second = await contentLocks(secondCourse.id, studentId);

    expect(await getCoursePathLockForStudent(secondCourse.id, studentId)).toBeNull();
    expect(second.pathLock).toBeNull();
    expect(second.items).toEqual([{ accessible: true, lockReason: null }]);
  });

  it('opens the later course once the learner meets an earlier course progress requirement, without completing it', async () => {
    const requirementPathId = await createPath(`Requirement lock ${siteName}`, true);
    await db
      .update(schema.learningPathCourse)
      .set({ requirement: { kind: 'progress', minProgressPercent: 100 } })
      .where(
        and(
          eq(schema.learningPathCourse.learningPathId, requirementPathId),
          eq(schema.learningPathCourse.courseId, firstCourse.id)
        )
      );
    const studentId = await createStudent('requirement-met');
    await joinPath(studentId, requirementPathId);
    await db
      .insert(schema.lessonCompletion)
      .values({ lessonId: firstCourse.lessonId, profileId: studentId, isComplete: true });

    expect(await getCoursePathLockForStudent(secondCourse.id, studentId)).toBeNull();
    expect((await contentLocks(secondCourse.id, studentId)).pathLock).toBeNull();
  });

  it('does not lock a course the learner also holds outside the path', async () => {
    const studentId = await createStudent('standalone');
    await joinPath(studentId);
    await grantCourse(secondCourse, studentId, 'IMPORT');

    expect(await getCoursePathLockForStudent(secondCourse.id, studentId)).toBeNull();
    expect((await contentLocks(secondCourse.id, studentId)).pathLock).toBeNull();
  });

  it('lets the path page open a course the learner also holds outside the path, and keeps it locked for a path-only learner', async () => {
    const directId = await createStudent('direct-journey');
    await joinPath(directId);
    await grantCourse(secondCourse, directId, 'IMPORT');
    const pathOnlyId = await createStudent('path-only-journey');
    await joinPath(pathOnlyId);

    const unlockedFor = async (profileId: string) => {
      const journey = await getPathJourney({ pathId, profileId, sequentialUnlock: true, certificatesEnabled: false });

      return journey.courses.map((course) => course.isUnlocked);
    };

    expect(await unlockedFor(directId)).toEqual([true, true]);
    expect(await unlockedFor(pathOnlyId)).toEqual([true, false]);

    const cachedStatus = async (profileId: string) => {
      await syncCourseProgressInLearningPaths(secondCourse.id, profileId);
      const [row] = await db
        .select({ status: schema.learningPathMemberCourse.status })
        .from(schema.learningPathMemberCourse)
        .innerJoin(
          schema.learningPathMember,
          eq(schema.learningPathMember.id, schema.learningPathMemberCourse.learningPathMemberId)
        )
        .innerJoin(
          schema.learningPathCourse,
          eq(schema.learningPathCourse.id, schema.learningPathMemberCourse.learningPathCourseId)
        )
        .where(
          and(
            eq(schema.learningPathMember.profileId, profileId),
            eq(schema.learningPathCourse.courseId, secondCourse.id)
          )
        );

      return row?.status;
    };

    expect(await cachedStatus(directId)).toBe('NOT_STARTED');
    expect(await cachedStatus(pathOnlyId)).toBe('LOCKED');
  });

  it('runs overlapping progress syncs of one learner one after the other, leaving one cache row per course', async () => {
    const studentId = await createStudent('overlapping-syncs');
    await joinPath(studentId);

    await Promise.all([
      syncCourseProgressInLearningPaths(firstCourse.id, studentId),
      syncCourseProgressInLearningPaths(secondCourse.id, studentId),
      syncCourseProgressInLearningPaths(firstCourse.id, studentId)
    ]);

    const rows = await db
      .select({ courseId: schema.learningPathCourse.courseId, status: schema.learningPathMemberCourse.status })
      .from(schema.learningPathMemberCourse)
      .innerJoin(
        schema.learningPathMember,
        eq(schema.learningPathMember.id, schema.learningPathMemberCourse.learningPathMemberId)
      )
      .innerJoin(
        schema.learningPathCourse,
        eq(schema.learningPathCourse.id, schema.learningPathMemberCourse.learningPathCourseId)
      )
      .where(eq(schema.learningPathMember.profileId, studentId));
    const statusByCourse = Object.fromEntries(rows.map((row) => [row.courseId, row.status]));

    expect(rows).toHaveLength(2);
    expect(statusByCourse).toEqual({ [firstCourse.id]: 'NOT_STARTED', [secondCourse.id]: 'LOCKED' });
  });

  it('makes a sync wait for the member lock and read the progress committed while it was held', async () => {
    const studentId = await createStudent('lock-wait');
    await joinPath(studentId);
    await syncCourseProgressInLearningPaths(firstCourse.id, studentId);

    const cachedStatuses = async () => {
      const rows = await db
        .select({ courseId: schema.learningPathCourse.courseId, status: schema.learningPathMemberCourse.status })
        .from(schema.learningPathMemberCourse)
        .innerJoin(
          schema.learningPathMember,
          eq(schema.learningPathMember.id, schema.learningPathMemberCourse.learningPathMemberId)
        )
        .innerJoin(
          schema.learningPathCourse,
          eq(schema.learningPathCourse.id, schema.learningPathMemberCourse.learningPathCourseId)
        )
        .where(eq(schema.learningPathMember.profileId, studentId));

      return Object.fromEntries(rows.map((row) => [row.courseId, row.status]));
    };

    expect((await cachedStatuses())[secondCourse.id]).toBe('LOCKED');

    let syncSettled = false;
    let waitingSync: Promise<void> = Promise.resolve();

    try {
      await db.transaction(async (tx) => {
        await tx
          .select({ id: schema.learningPathMember.id })
          .from(schema.learningPathMember)
          .where(
            and(
              eq(schema.learningPathMember.learningPathId, pathId),
              eq(schema.learningPathMember.profileId, studentId)
            )
          )
          .for('update');
        await tx
          .insert(schema.lessonCompletion)
          .values({ lessonId: firstCourse.lessonId, profileId: studentId, isComplete: true });
        const completedAt = new Date().toISOString();
        await tx
          .update(schema.groupmember)
          .set({ completedAt })
          .where(and(eq(schema.groupmember.groupId, firstCourse.groupId), eq(schema.groupmember.profileId, studentId)));

        waitingSync = syncCourseProgressInLearningPaths(firstCourse.id, studentId).finally(() => {
          syncSettled = true;
        });
        waitingSync.catch(() => undefined);
        await new Promise((resolve) => setTimeout(resolve, 500));

        expect(syncSettled).toBe(false);
      });
    } finally {
      await waitingSync.catch(() => undefined);
    }

    await waitingSync;

    expect(await cachedStatuses()).toEqual({ [firstCourse.id]: 'COMPLETED', [secondCourse.id]: 'NOT_STARTED' });
  });

  it('leaves progress alone when a sync waits on an unpublish of the path', async () => {
    const studentId = await createStudent('unpublish-wait');
    await joinPath(studentId);
    await syncCourseProgressInLearningPaths(firstCourse.id, studentId);
    await db
      .insert(schema.lessonCompletion)
      .values({ lessonId: firstCourse.lessonId, profileId: studentId, isComplete: true });
    const completedAt = new Date().toISOString();
    await db
      .update(schema.groupmember)
      .set({ completedAt })
      .where(and(eq(schema.groupmember.groupId, firstCourse.groupId), eq(schema.groupmember.profileId, studentId)));

    const memberStatus = async () => {
      const [row] = await db
        .select({ completedCourseCount: schema.learningPathMember.completedCourseCount })
        .from(schema.learningPathMember)
        .where(
          and(eq(schema.learningPathMember.learningPathId, pathId), eq(schema.learningPathMember.profileId, studentId))
        );

      return row?.completedCourseCount;
    };

    let syncSettled = false;
    let waitingSync: Promise<void> = Promise.resolve();

    try {
      await db.transaction(async (tx) => {
        await tx
          .select({ id: schema.learningPath.id })
          .from(schema.learningPath)
          .where(eq(schema.learningPath.id, pathId))
          .for('update');
        await tx.update(schema.learningPath).set({ isPublished: false }).where(eq(schema.learningPath.id, pathId));

        waitingSync = syncCourseProgressInLearningPaths(firstCourse.id, studentId).finally(() => {
          syncSettled = true;
        });
        waitingSync.catch(() => undefined);
        await new Promise((resolve) => setTimeout(resolve, 500));

        expect(syncSettled).toBe(false);
      });
    } finally {
      await waitingSync.catch(() => undefined);
    }

    try {
      await waitingSync;

      expect(await memberStatus()).toBe(0);
    } finally {
      await db.update(schema.learningPath).set({ isPublished: true }).where(eq(schema.learningPath.id, pathId));
    }
  });

  it('never locks a course through an unpublished path, and locks it once that path is published', async () => {
    const draftPathId = await createPath(`Draft ${siteName}`, false);
    const studentId = await createStudent('draft-path');
    await joinPath(studentId, draftPathId);

    expect(await getPathsContainingCourseForMember(secondCourse.id, studentId)).toEqual([]);
    expect(await getCoursePathLockForStudent(secondCourse.id, studentId)).toBeNull();
    await expect(getCourse(secondCourse.id, undefined, studentId)).rejects.toMatchObject({ statusCode: 404 });

    await db.update(schema.learningPath).set({ isPublished: true }).where(eq(schema.learningPath.id, draftPathId));

    const paths = await getPathsContainingCourseForMember(secondCourse.id, studentId);
    expect(paths.map((path) => path.id)).toEqual([draftPathId]);
    expect(await getCoursePathLockForStudent(secondCourse.id, studentId)).toMatchObject({
      pathId: draftPathId,
      blockingCourseId: firstCourse.id
    });
  });
});

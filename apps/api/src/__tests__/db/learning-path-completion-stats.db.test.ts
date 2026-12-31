import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import { getCourseCompletionStatsForProfile, listCourseCompletionStatsForProfile } from '@cio/db/queries/learning-path';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('path course completion stats (database)', () => {
  const orgId = randomUUID();
  const siteName = `path-stats-${orgId.slice(0, 8)}`;
  let groupId = '';
  let courseId = '';
  let userId = '';

  beforeAll(async () => {
    await db.insert(schema.organization).values({ id: orgId, name: `Path stats ${siteName}`, siteName });
    const [group] = await db.insert(schema.group).values({ name: 'Path stats', organizationId: orgId }).returning();
    groupId = group.id;
    const [course] = await db
      .insert(schema.course)
      .values({ title: 'Path stats', description: '', groupId, slug: siteName, isPublished: true, status: 'ACTIVE' })
      .returning();
    courseId = course.id;
    const email = `learner-${siteName}@path-stats.test`;
    const [userRow] = await db.insert(schema.user).values({ name: 'Learner', email, emailVerified: true }).returning();
    userId = userRow.id;
    await db.insert(schema.profile).values({ id: userId, fullname: 'Learner', username: `learner-${siteName}`, email });
  });

  afterAll(async () => {
    await db.delete(schema.lesson).where(eq(schema.lesson.courseId, courseId));
    await db.delete(schema.course).where(eq(schema.course.id, courseId));
    await db.delete(schema.group).where(eq(schema.group.id, groupId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    await db.delete(schema.profile).where(eq(schema.profile.id, userId));
    await db.delete(schema.user).where(eq(schema.user.id, userId));
  });

  it('ignores lessons whose completion policy is none, so a course holding only those counts as done', async () => {
    await db
      .insert(schema.lesson)
      .values({ title: 'Optional', courseId, order: 1, slug: `optional-${siteName}`, completionPolicy: 'none' });

    const stats = await getCourseCompletionStatsForProfile(courseId, userId);

    expect(stats.totalLessons).toBe(0);
    expect(stats.isComplete).toBe(true);
  });

  it('counts lessons that need completing and leaves the course incomplete until they are done', async () => {
    await db
      .insert(schema.lesson)
      .values({ title: 'Required', courseId, order: 2, slug: `required-${siteName}`, completionPolicy: 'manual' });

    const stats = await getCourseCompletionStatsForProfile(courseId, userId);

    expect(stats.totalLessons).toBe(1);
    expect(stats.isComplete).toBe(false);
  });
});

describe.skipIf(!shouldRun)('batched path course completion stats (database)', () => {
  const orgId = randomUUID();
  const siteName = `path-batch-${orgId.slice(0, 8)}`;
  const groupIds: string[] = [];
  const courseIds: string[] = [];
  const lessonIds: string[] = [];
  let userId = '';

  async function createCourse(label: string) {
    const [group] = await db.insert(schema.group).values({ name: label, organizationId: orgId }).returning();
    groupIds.push(group.id);
    const slug = `${siteName}-${label}`;
    const [course] = await db
      .insert(schema.course)
      .values({ title: label, description: '', groupId: group.id, slug, isPublished: true, status: 'ACTIVE' })
      .returning();
    courseIds.push(course.id);
    await db.insert(schema.groupmember).values({ groupId: group.id, profileId: userId, roleId: ROLE.STUDENT });

    return course.id;
  }

  async function addLesson(courseId: string, label: string, completionPolicy: 'manual' | 'none') {
    const [lesson] = await db
      .insert(schema.lesson)
      .values({ title: label, courseId, order: 1, slug: `${siteName}-${label}`, completionPolicy })
      .returning();
    lessonIds.push(lesson.id);

    return lesson.id;
  }

  beforeAll(async () => {
    await db.insert(schema.organization).values({ id: orgId, name: `Path batch ${siteName}`, siteName });
    const email = `learner-${siteName}@path-stats.test`;
    const [userRow] = await db.insert(schema.user).values({ name: 'Learner', email, emailVerified: true }).returning();
    userId = userRow.id;
    await db.insert(schema.profile).values({ id: userId, fullname: 'Learner', username: `learner-${siteName}`, email });
  });

  afterAll(async () => {
    if (lessonIds.length) {
      await db.delete(schema.lessonCompletion).where(inArray(schema.lessonCompletion.lessonId, lessonIds));
      await db.delete(schema.lesson).where(inArray(schema.lesson.id, lessonIds));
    }
    if (groupIds.length) {
      await db.delete(schema.groupmember).where(inArray(schema.groupmember.groupId, groupIds));
    }
    if (courseIds.length) {
      await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    }
    if (groupIds.length) {
      await db.delete(schema.group).where(inArray(schema.group.id, groupIds));
    }
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    await db.delete(schema.profile).where(eq(schema.profile.id, userId));
    await db.delete(schema.user).where(eq(schema.user.id, userId));
  });

  it('reads every course of a path in one batch, with the same counts and completion rules', async () => {
    const finishedCourseId = await createCourse('finished');
    const finishedLessonId = await addLesson(finishedCourseId, 'finished-lesson', 'manual');
    await addLesson(finishedCourseId, 'finished-optional', 'none');
    await db
      .insert(schema.lessonCompletion)
      .values({ lessonId: finishedLessonId, profileId: userId, isComplete: true });
    const finishedGroupId = groupIds[groupIds.length - 1];
    await db
      .update(schema.groupmember)
      .set({ completedAt: new Date().toISOString() })
      .where(eq(schema.groupmember.groupId, finishedGroupId));

    const startedCourseId = await createCourse('started');
    const startedLessonId = await addLesson(startedCourseId, 'started-lesson-1', 'manual');
    await addLesson(startedCourseId, 'started-lesson-2', 'manual');
    await db.insert(schema.lessonCompletion).values({ lessonId: startedLessonId, profileId: userId, isComplete: true });

    const emptyCourseId = await createCourse('empty');
    const missingCourseId = randomUUID();
    const requestedIds = [finishedCourseId, startedCourseId, emptyCourseId, missingCourseId, startedCourseId];

    const batched = await listCourseCompletionStatsForProfile(requestedIds, userId);

    expect([...batched.keys()].sort()).toEqual(
      [finishedCourseId, startedCourseId, emptyCourseId, missingCourseId].sort()
    );

    expect(batched.get(finishedCourseId)).toMatchObject({
      totalLessons: 1,
      completedLessons: 1,
      isRecordedComplete: true,
      isComplete: true
    });
    expect(batched.get(startedCourseId)).toMatchObject({
      totalLessons: 2,
      completedLessons: 1,
      isRecordedComplete: false,
      isComplete: false
    });
    expect(batched.get(emptyCourseId)).toMatchObject({ totalLessons: 0, isRecordedComplete: false, isComplete: true });
    expect(batched.get(missingCourseId)).toEqual({
      totalLessons: 0,
      completedLessons: 0,
      totalExercises: 0,
      completedExercises: 0,
      totalActivities: 0,
      completedActivities: 0,
      isRecordedComplete: false,
      isComplete: true
    });
    await expect(getCourseCompletionStatsForProfile(startedCourseId, userId)).resolves.toEqual(
      batched.get(startedCourseId)
    );
  });

  it('returns an empty map for no courses', async () => {
    await expect(listCourseCompletionStatsForProfile([], userId)).resolves.toEqual(new Map());
  });
});

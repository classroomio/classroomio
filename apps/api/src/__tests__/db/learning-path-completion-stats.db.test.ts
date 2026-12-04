import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import { getCourseCompletionStatsForProfile } from '@cio/db/queries/learning-path';
import * as schema from '@cio/db/schema';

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

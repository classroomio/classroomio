import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import {
  getLessonVideoRefByServiceVideoId,
  saveLessonVideoRef,
  setLessonVideoRefStatus
} from '@cio/db/queries/lesson-video-ref';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('lesson video pointer (database)', () => {
  const organizationId = randomUUID();
  const label = `lesson-video-ref-${organizationId.slice(0, 8)}`;
  const videoId = `video-${organizationId.slice(0, 8)}`;
  let groupId = '';
  let courseId = '';
  let lessonId = '';

  const key = { organizationId, lessonId: '', contentHash: 'a'.repeat(64), language: 'en' };

  function save(generatedAt?: string) {
    return saveLessonVideoRef({ ...key, courseId, serviceVideoId: videoId, generatedAt });
  }

  const publish = () => setLessonVideoRefStatus({ organizationId, serviceVideoId: videoId, status: 'published' });

  async function readRef() {
    const ref = await getLessonVideoRefByServiceVideoId({ organizationId, serviceVideoId: videoId });

    if (!ref) throw new Error('Expected a saved lesson video reference');

    return ref;
  }

  beforeAll(async () => {
    await db.insert(schema.organization).values({ id: organizationId, name: label });
    const [group] = await db.insert(schema.group).values({ name: label, organizationId }).returning();
    const [course] = await db
      .insert(schema.course)
      .values({ title: label, description: '', groupId: group.id, slug: label, isPublished: true, status: 'ACTIVE' })
      .returning();
    const [lesson] = await db
      .insert(schema.lesson)
      .values({ courseId: course.id, title: label, slug: label, order: 1 })
      .returning();

    groupId = group.id;
    courseId = course.id;
    lessonId = lesson.id;
    key.lessonId = lesson.id;
  });

  afterAll(async () => {
    await db.delete(schema.lesson).where(eq(schema.lesson.id, lessonId));
    await db.delete(schema.course).where(eq(schema.course.id, courseId));
    await db.delete(schema.group).where(eq(schema.group.id, groupId));
    await db.delete(schema.organization).where(eq(schema.organization.id, organizationId));
  });

  beforeEach(async () => {
    await db.delete(schema.lessonVideoRef).where(eq(schema.lessonVideoRef.organizationId, organizationId));
  });

  it('stays published when the same generation, or none that is known, is saved again', async () => {
    await save('2026-12-19T09:00:00.000Z');
    await publish();
    await save('2026-12-19T09:00:00.000Z');
    await save();

    expect((await readRef()).status).toBe('published');
  });

  it('becomes a draft when a later generation is saved under the same id', async () => {
    await save('2026-12-19T09:00:00.000Z');
    await publish();
    await save('2026-12-20T09:00:00.000Z');

    expect((await readRef()).status).toBe('draft');
  });

  it('stays published when an earlier generation arrives late', async () => {
    await save('2026-12-20T09:00:00.000Z');
    await publish();
    await save('2026-12-19T09:00:00.000Z');
    const ref = await readRef();

    expect(ref.status).toBe('published');
    expect(new Date(ref.generatedAt!).toISOString()).toBe('2026-12-20T09:00:00.000Z');
  });
});

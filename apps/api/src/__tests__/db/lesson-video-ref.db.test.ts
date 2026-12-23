import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import {
  claimLessonVideoRefMetering,
  getLessonVideoRefByServiceVideoId,
  releaseLessonVideoRefMetering,
  saveLessonVideoRef
} from '@cio/db/queries/lesson-video-ref';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('lesson video pointer metering (database)', () => {
  const organizationId = randomUUID();
  const label = `lesson-video-ref-${organizationId.slice(0, 8)}`;
  const videoId = `video-${organizationId.slice(0, 8)}`;
  let groupId = '';
  let courseId = '';
  let lessonId = '';

  const key = { organizationId, lessonId: '', contentHash: 'a'.repeat(64), language: 'en' };

  function envelope(signature: string, tokens: number) {
    return {
      receipt: { v: 1, videoId, organizationId, lessonId, generatedAt: '2026-12-19T09:00:00.000Z' },
      signature,
      llm: { promptTokens: tokens }
    };
  }

  function metering(signature: string, tokens: number) {
    return { signature, tokens, ttsCharacters: 0, meteredAt: new Date().toISOString() };
  }

  async function save(signature: string, tokens: number) {
    return saveLessonVideoRef({ ...key, courseId, serviceVideoId: videoId, usageReceipt: envelope(signature, tokens) });
  }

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

  it('charges once when the same receipt is saved and claimed twice', async () => {
    const signature = 'b'.repeat(64);

    await save(signature, 2800);
    const firstClaim = await claimLessonVideoRefMetering({
      organizationId,
      serviceVideoId: videoId,
      metering: metering(signature, 2800)
    });

    expect(firstClaim).not.toBeNull();

    await save(signature, 2800);
    const secondClaim = await claimLessonVideoRefMetering({
      organizationId,
      serviceVideoId: videoId,
      metering: metering(signature, 2800)
    });
    const stored = await readRef();

    expect(secondClaim).toBeNull();
    expect((stored.usageReceipt as { metering?: { signature?: string } }).metering?.signature).toBe(signature);
  });

  it('charges a new generation again because its receipt carries a new signature', async () => {
    const signature = 'c'.repeat(64);

    await save(signature, 900);
    const claim = await claimLessonVideoRefMetering({
      organizationId,
      serviceVideoId: videoId,
      metering: metering(signature, 900)
    });
    const stored = await readRef();

    expect(claim).not.toBeNull();
    expect((stored.usageReceipt as { signature?: string }).signature).toBe(signature);
  });

  it('refuses to claim a signature the stored pointer does not hold', async () => {
    const claim = await claimLessonVideoRefMetering({
      organizationId,
      serviceVideoId: videoId,
      metering: metering('d'.repeat(64), 2800)
    });

    expect(claim).toBeNull();
  });

  it('releases only the claim of the signature that failed to charge', async () => {
    const stored = await readRef();
    const claimed = (stored.usageReceipt as { metering?: { signature?: string } }).metering?.signature ?? '';

    await releaseLessonVideoRefMetering({ organizationId, serviceVideoId: videoId, signature: 'e'.repeat(64) });
    const afterForeignRelease = await readRef();

    expect((afterForeignRelease.usageReceipt as { metering?: unknown }).metering).toBeDefined();

    await releaseLessonVideoRefMetering({ organizationId, serviceVideoId: videoId, signature: claimed });
    const afterOwnRelease = await readRef();

    expect((afterOwnRelease.usageReceipt as { metering?: unknown }).metering).toBeUndefined();

    const reclaim = await claimLessonVideoRefMetering({
      organizationId,
      serviceVideoId: videoId,
      metering: metering(claimed, 900)
    });

    expect(reclaim).not.toBeNull();
  });
});

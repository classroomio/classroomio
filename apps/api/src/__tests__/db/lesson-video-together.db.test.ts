import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@api/services/lesson-video/service-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/services/lesson-video/service-client')>()),
  createPlayback: async () => ({ token: 'token', playerUrl: 'p', expiresAt: 'later' }),
  publishVideo: async () => setTimeout(20),
  unpublishVideo: async () => setTimeout(20)
}));

import { attachLessonVideoBlock } from '@api/services/lesson-video/blocks';
import { approveLessonVideo, getLessonVideoForLesson, unapproveLessonVideo } from '@api/services/lesson-video/read';
import { getLessonBlocks } from '@cio/core/services/block/block';
import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('teachers at work on one lesson video at the same moment (database)', () => {
  const organizationId = randomUUID();
  const label = `lesson-video-together-${organizationId.slice(0, 8)}`;
  let courseId = '';
  let lessonId = '';
  let groupId = '';

  beforeAll(async () => {
    vi.stubEnv('LESSON_VIDEO_SERVICE_URL', 'https://video.test');
    vi.stubEnv('LESSON_VIDEO_SERVICE_KEY', 'service-key');
    vi.stubEnv('LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS', '1500');
    await db.insert(schema.organization).values({ id: organizationId, name: label });
    const [group] = await db.insert(schema.group).values({ name: label, organizationId }).returning();
    const [course] = await db
      .insert(schema.course)
      .values({ title: label, description: '', groupId: group.id, slug: label, isPublished: true, status: 'ACTIVE' })
      .returning();
    groupId = group.id;
    courseId = course.id;
  });

  beforeEach(async () => {
    const slug = randomUUID();
    const [lesson] = await db.insert(schema.lesson).values({ courseId, title: slug, slug, order: 1 }).returning();
    lessonId = lesson.id;
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db.delete(schema.lesson).where(eq(schema.lesson.courseId, courseId));
    await db.delete(schema.course).where(eq(schema.course.id, courseId));
    await db.delete(schema.group).where(eq(schema.group.id, groupId));
    await db.delete(schema.organization).where(eq(schema.organization.id, organizationId));
  });

  async function addVideo(language = 'en') {
    const serviceVideoId = `video-${randomUUID()}`;
    await db
      .insert(schema.lessonVideoRef)
      .values({ organizationId, courseId, lessonId, serviceVideoId, contentHash: 'a'.repeat(64), language });

    return serviceVideoId;
  }

  const videoOf = (videoId: string) => ({
    organizationId,
    lessonId,
    language: 'en',
    videoId,
    viewer: 'team' as const
  });

  async function publishedVideos() {
    const rows = await db
      .select({ id: schema.lessonVideoRef.serviceVideoId })
      .from(schema.lessonVideoRef)
      .where(and(eq(schema.lessonVideoRef.lessonId, lessonId), eq(schema.lessonVideoRef.status, 'published')));

    return rows.map(({ id }) => id);
  }

  it('leaves one video public when each publishes another', async () => {
    const videos = [await addVideo(), await addVideo(), await addVideo()];
    await Promise.all(videos.map((videoId) => approveLessonVideo(videoOf(videoId))));

    expect(await publishedVideos()).toHaveLength(1);
  });

  it('ends in the state that was asked for last when one publishes and one unpublishes', async () => {
    const videoId = await addVideo();
    const [published, unpublished] = await Promise.all([
      approveLessonVideo(videoOf(videoId)),
      unapproveLessonVideo(videoOf(videoId))
    ]);
    const isPublishedLast = published.updatedAt > unpublished.updatedAt;

    expect(await publishedVideos()).toEqual(isPublishedLast ? [videoId] : []);
  });

  it('adds one block when each adds the video to the lesson, and one more for another language', async () => {
    await addVideo();
    await addVideo('es');
    const attach = (language: string) => attachLessonVideoBlock({ courseId, lessonId, language, actorProfileId: null });
    const attached = await Promise.all([attach('en'), attach('en'), attach('es'), attach('en')]);
    const blocks = await getLessonBlocks(lessonId);

    expect(blocks.map(({ data }) => data.language).sort()).toEqual(['en', 'es']);
    expect(attached.filter(({ created }) => created)).toHaveLength(2);
    expect(attached[0].block.id).toBe(attached[1].block.id);
  });

  it('reads the video it is asked for, and one in another language when there is no English one', async () => {
    const spanish = await addVideo('es');
    const read = (videoId?: string) =>
      getLessonVideoForLesson({ organizationId, lessonId, language: 'en', videoId, viewer: 'team' });

    expect(await read()).toMatchObject({ videoId: spanish, language: 'es' });

    const older = await addVideo();
    const newer = await addVideo();
    await db
      .update(schema.lessonVideoRef)
      .set({ createdAt: '2026-12-01T00:00:00.000Z' })
      .where(eq(schema.lessonVideoRef.serviceVideoId, older));

    expect(await read()).toMatchObject({ videoId: newer, language: 'en' });
    expect(await read(older)).toMatchObject({ videoId: older });
    expect(await read('video-of-another-lesson')).toBeNull();
  });
});

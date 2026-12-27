import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type ServiceAction = 'publish' | 'unpublish' | 'delete';

const service = vi.hoisted(() => ({
  publicVideos: new Map<string, string>(),
  lessons: new Map<string, string>(),
  delayMs: 0,
  failing: new Set<string>(),
  unreachable: new Set<string>()
}));

vi.mock('@api/services/lesson-video/service-client', async (importOriginal) => {
  const { AppError } = await import('@cio/utils/errors');
  const answer = async (action: ServiceAction, videoId: string, change: (lessonId: string) => void) => {
    await setTimeout(service.delayMs);
    const isFailing = service.failing.delete(action);
    if (isFailing) throw new AppError('refused', 'INTERNAL', 502);
    const isUnreachable = service.unreachable.delete(action);
    if (isUnreachable) throw new AppError('unreachable', 'LESSON_VIDEO_SERVICE_ERROR', 503);
    change(service.lessons.get(videoId)!);
  };
  const hide = (lessonId: string, videoId: string) => {
    if (service.publicVideos.get(lessonId) === videoId) service.publicVideos.delete(lessonId);
  };

  return {
    ...(await importOriginal<typeof import('@api/services/lesson-video/service-client')>()),
    createPlayback: async (_config: unknown, input: { videoId: string; lessonId: string; viewer: string }) => {
      const isPublic = service.publicVideos.get(input.lessonId) === input.videoId;
      if (input.viewer === 'student' && !isPublic) throw new AppError('not public', 'NOTHING_PUBLISHED', 502);

      return { token: input.videoId, playerUrl: 'p', expiresAt: 'later' };
    },
    publishVideo: (_config: unknown, videoId: string) =>
      answer('publish', videoId, (lessonId) => service.publicVideos.set(lessonId, videoId)),
    unpublishVideo: (_config: unknown, videoId: string) =>
      answer('unpublish', videoId, (lessonId) => hide(lessonId, videoId)),
    deleteVideo: (_config: unknown, videoId: string) => answer('delete', videoId, (lessonId) => hide(lessonId, videoId))
  };
});

import { attachLessonVideoBlock, enrichLessonVideoBlocks } from '@api/services/lesson-video/blocks';
import { approveLessonVideo, deleteLessonVideo, unapproveLessonVideo } from '@api/services/lesson-video/read';
import { getLessonBlocks } from '@cio/core/services/block/block';
import { db } from '@cio/db/drizzle';
import { claimLessonVideoVoice } from '@cio/db/queries/lesson-video-ref';
import * as schema from '@cio/db/schema';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);
const MORE_THAN_THE_POOL = 12;
const SLOW_SERVICE_MS = 1_500;

describe.skipIf(!shouldRun)('the public video of a lesson (database)', () => {
  const organizationId = randomUUID();
  const label = `lesson-video-public-${organizationId.slice(0, 8)}`;
  let courseId = '';
  let lessonId = '';
  let groupId = '';

  async function addLesson() {
    const slug = randomUUID();
    const [lesson] = await db.insert(schema.lesson).values({ courseId, title: slug, slug, order: 1 }).returning();

    return lesson.id;
  }

  async function addVideo(ofLesson = lessonId) {
    const serviceVideoId = `video-${randomUUID()}`;
    service.lessons.set(serviceVideoId, ofLesson);
    const [ref] = await db
      .insert(schema.lessonVideoRef)
      .values({
        organizationId,
        courseId,
        lessonId: ofLesson,
        serviceVideoId,
        contentHash: 'a'.repeat(64),
        language: 'en'
      })
      .returning();

    return { videoId: serviceVideoId, refId: ref.id, lessonId: ofLesson };
  }

  const named = (video: { videoId: string; lessonId: string }) => ({
    organizationId,
    lessonId: video.lessonId,
    language: 'en',
    videoId: video.videoId,
    viewer: 'team' as const
  });

  async function storedVideos() {
    const rows = await db
      .select({ id: schema.lessonVideoRef.serviceVideoId, status: schema.lessonVideoRef.status })
      .from(schema.lessonVideoRef)
      .where(eq(schema.lessonVideoRef.lessonId, lessonId));

    return new Map(rows.map(({ id, status }) => [id, status]));
  }

  async function videoStudentsSee() {
    const blocks = await getLessonBlocks(lessonId);
    const [block] = await enrichLessonVideoBlocks(blocks, { courseId, viewer: 'student' });
    const playback = block?.data.playback as { token: string } | undefined;

    return playback?.token;
  }

  async function failStatusChanges() {
    await db.execute(
      sql.raw(`CREATE OR REPLACE FUNCTION lesson_video_public_fail() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'status not saved'; END $$ LANGUAGE plpgsql`)
    );
    await db.execute(
      sql.raw(`CREATE OR REPLACE TRIGGER lesson_video_public_fail BEFORE UPDATE OF status ON lesson_video_ref
        FOR EACH ROW WHEN (NEW.organization_id = '${organizationId}') EXECUTE FUNCTION lesson_video_public_fail()`)
    );
  }

  async function saveStatusChanges() {
    await db.execute(sql.raw('DROP TRIGGER IF EXISTS lesson_video_public_fail ON lesson_video_ref'));
  }

  beforeAll(async () => {
    vi.stubEnv('LESSON_VIDEO_SERVICE_URL', 'https://video.test');
    vi.stubEnv('LESSON_VIDEO_SERVICE_KEY', 'service-key');
    vi.stubEnv('LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS', '1500');
    vi.spyOn(console, 'error').mockImplementation(() => {});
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
    await saveStatusChanges();
    service.delayMs = 0;
    service.failing.clear();
    lessonId = await addLesson();
  });

  afterAll(async () => {
    await saveStatusChanges();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await db.delete(schema.lesson).where(eq(schema.lesson.courseId, courseId));
    await db.delete(schema.course).where(eq(schema.course.id, courseId));
    await db.delete(schema.group).where(eq(schema.group.id, groupId));
    await db.delete(schema.organization).where(eq(schema.organization.id, organizationId));
  });

  it.each([
    ['published', approveLessonVideo],
    ['unpublished', unapproveLessonVideo],
    ['deleted', deleteLessonVideo]
  ])('leaves the database free while videos are %s by a slow service', async (_action, change) => {
    const lessons = await Promise.all(Array.from({ length: MORE_THAN_THE_POOL }, addLesson));
    const videos = await Promise.all(lessons.map((id) => addVideo(id)));
    service.delayMs = SLOW_SERVICE_MS;
    const changes = Promise.all(videos.map((video) => change(named(video))));
    await setTimeout(SLOW_SERVICE_MS / 3);

    const askedAt = Date.now();
    await db.execute(sql`select 1`);
    const waitedMs = Date.now() - askedAt;
    await changes;

    expect(waitedMs).toBeLessThan(SLOW_SERVICE_MS / 3);
  });

  it('leaves the database free while many publish in the same lesson', async () => {
    const video = await addVideo();
    service.delayMs = 100;
    const changes = Promise.all(Array.from({ length: MORE_THAN_THE_POOL }, () => approveLessonVideo(named(video))));
    await setTimeout(300);

    const askedAt = Date.now();
    await db.execute(sql`select 1`);
    const waitedMs = Date.now() - askedAt;
    await changes;

    expect(waitedMs).toBeLessThan(500);
    expect(await storedVideos()).toEqual(new Map([[video.videoId, 'published']]));
  });

  describe('when a publish fails', () => {
    async function publishedAndNewer() {
      const old = await addVideo();
      const newer = await addVideo();
      await attachLessonVideoBlock({ courseId, lessonId, language: 'en', actorProfileId: null });
      await approveLessonVideo(named(old));

      return { old, newer };
    }

    it.each(['service', 'database'])('keeps the old video for students when the %s fails', async (side) => {
      const { old, newer } = await publishedAndNewer();
      if (side === 'service') service.failing.add('publish');
      else await failStatusChanges();

      await expect(approveLessonVideo(named(newer))).rejects.toThrow();

      expect(await videoStudentsSee()).toBe(old.videoId);
      expect(service.publicVideos.get(lessonId)).toBe(old.videoId);
      expect((await storedVideos()).get(old.videoId)).toBe('published');

      await saveStatusChanges();
      await approveLessonVideo(named(newer));

      expect(await videoStudentsSee()).toBe(newer.videoId);
    });

    it('puts the service right when it is on another video than ours', async () => {
      const { old, newer } = await publishedAndNewer();
      service.publicVideos.set(lessonId, newer.videoId);

      expect(await videoStudentsSee()).toBe(old.videoId);
      expect(service.publicVideos.get(lessonId)).toBe(old.videoId);
    });

    it('shows students the video the service has while it cannot be put right', async () => {
      const { newer } = await publishedAndNewer();
      service.publicVideos.set(lessonId, newer.videoId);
      service.failing.add('publish');

      expect(await videoStudentsSee()).toBe(newer.videoId);
    });

    it('brings the published video back when the service has none', async () => {
      const { old } = await publishedAndNewer();
      service.publicVideos.delete(lessonId);

      expect(await videoStudentsSee()).toBe(old.videoId);
    });

    it('keeps the video for students when it could not be unpublished', async () => {
      const { old } = await publishedAndNewer();
      await failStatusChanges();

      await expect(unapproveLessonVideo(named(old))).rejects.toThrow();

      expect(await videoStudentsSee()).toBe(old.videoId);
    });
  });

  it('deletes the video it is asked for, and refuses one of another lesson', async () => {
    const older = await addVideo();
    const newer = await addVideo();
    const elsewhere = await addVideo(await addLesson());

    await expect(deleteLessonVideo({ ...named(elsewhere), lessonId })).rejects.toMatchObject({ statusCode: 404 });
    await deleteLessonVideo(named(older));

    expect([...(await storedVideos()).keys()]).toEqual([newer.videoId]);
    expect(service.lessons.has(elsewhere.videoId)).toBe(true);
  });

  it('gives a video no voice while it is being deleted, and again once the deletion failed', async () => {
    const video = await addVideo();
    const longAgo = new Date(Date.now() - 60_000).toISOString();
    service.delayMs = 200;
    service.failing.add('delete');
    const deletion = deleteLessonVideo(named(video)).catch(() => 'failed');
    await setTimeout(100);

    expect(await claimLessonVideoVoice(video.refId, longAgo)).toBeNull();
    expect(await deletion).toBe('failed');
    expect(await claimLessonVideoVoice(video.refId, longAgo)).not.toBeNull();
  });

  it('gives a video no voice after a deletion that may still land', async () => {
    const video = await addVideo();
    service.unreachable.add('delete');
    await expect(deleteLessonVideo(named(video))).rejects.toMatchObject({ statusCode: 503 });

    const longAgo = new Date(Date.now() - 60_000).toISOString();
    expect(await claimLessonVideoVoice(video.refId, longAgo)).toBeNull();
  });

  it('does not undo a newer change after its turn was taken over', async () => {
    const stalled = await addVideo();
    const newer = await addVideo();
    const claims = schema.lessonVideoChangeClaim;
    service.delayMs = 300;
    const late = approveLessonVideo(named(stalled)).catch((error) => error);
    await setTimeout(150);
    const longAgo = new Date(Date.now() - 20 * 60_000).toISOString();
    await db.update(claims).set({ startedAt: longAgo }).where(eq(claims.lessonId, lessonId));
    await approveLessonVideo(named(newer));

    expect(await late).toMatchObject({ statusCode: 503 });
    expect((await storedVideos()).get(newer.videoId)).toBe('published');
    expect((await storedVideos()).get(stalled.videoId)).toBe('draft');
  });

  it('leaves the service on the newer video when the request before it lost its turn', async () => {
    const old = await addVideo();
    const stalled = await addVideo();
    const newer = await addVideo();
    const claims = schema.lessonVideoChangeClaim;
    await approveLessonVideo(named(old));
    service.delayMs = 300;
    const late = approveLessonVideo(named(stalled)).catch((error) => error);
    await setTimeout(150);
    const longAgo = new Date(Date.now() - 20 * 60_000).toISOString();
    await db.update(claims).set({ startedAt: longAgo }).where(eq(claims.lessonId, lessonId));
    await approveLessonVideo(named(newer));

    expect(await late).toMatchObject({ statusCode: 503 });
    expect((await storedVideos()).get(newer.videoId)).toBe('published');
    expect(service.publicVideos.get(lessonId)).toBe(newer.videoId);
  });

  it('restores in a new turn when it cannot tell whether it still has its own', async () => {
    const old = await addVideo();
    const newer = await addVideo();
    await approveLessonVideo(named(old));
    service.delayMs = 300;
    service.failing.add('publish');
    const failed = approveLessonVideo(named(newer)).catch((error) => error);
    await setTimeout(150);
    service.publicVideos.set(lessonId, newer.videoId);
    await db.execute(
      sql.raw(`CREATE OR REPLACE FUNCTION lesson_video_renew_fail() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'claim not renewed'; END $$ LANGUAGE plpgsql`)
    );
    await db.execute(
      sql.raw(`CREATE OR REPLACE TRIGGER lesson_video_renew_fail BEFORE UPDATE ON lesson_video_change_claim
        FOR EACH ROW WHEN (OLD.lesson_id = '${lessonId}') EXECUTE FUNCTION lesson_video_renew_fail()`)
    );

    try {
      expect(await failed).toMatchObject({ statusCode: 502 });
      expect(service.publicVideos.get(lessonId)).toBe(old.videoId);
    } finally {
      await db.execute(sql.raw('DROP TRIGGER IF EXISTS lesson_video_renew_fail ON lesson_video_change_claim'));
    }
  });

  it('gives a video no voice when the service deleted it and our row could not be', async () => {
    const video = await addVideo();
    await db.execute(
      sql.raw(`CREATE OR REPLACE FUNCTION lesson_video_delete_fail() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'row not deleted'; END $$ LANGUAGE plpgsql`)
    );
    await db.execute(
      sql.raw(`CREATE OR REPLACE TRIGGER lesson_video_delete_fail BEFORE DELETE ON lesson_video_ref
        FOR EACH ROW WHEN (OLD.service_video_id = '${video.videoId}') EXECUTE FUNCTION lesson_video_delete_fail()`)
    );
    const longAgo = new Date(Date.now() - 60_000).toISOString();

    try {
      await expect(deleteLessonVideo(named(video))).rejects.toThrow();
      expect(await claimLessonVideoVoice(video.refId, longAgo)).toBeNull();
    } finally {
      await db.execute(sql.raw('DROP TRIGGER IF EXISTS lesson_video_delete_fail ON lesson_video_ref'));
    }

    await deleteLessonVideo(named(video));
    expect((await storedVideos()).size).toBe(0);
  });

  it('takes over from a request that died in the middle of a change', async () => {
    const video = await addVideo();
    const startedAt = new Date(Date.now() - 20 * 60_000).toISOString();
    await db.insert(schema.lessonVideoChangeClaim).values({ lessonId, language: 'en', startedAt });
    await approveLessonVideo(named(video));

    expect((await storedVideos()).get(video.videoId)).toBe('published');
    expect(
      await db.select().from(schema.lessonVideoChangeClaim).where(eq(schema.lessonVideoChangeClaim.lessonId, lessonId))
    ).toEqual([]);
  });
});

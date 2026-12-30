import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => {
  process.env.OBJECT_STORAGE_ENDPOINT = 'https://storage.test';
  process.env.OBJECT_STORAGE_ACCESS_KEY_ID = 'key';
  process.env.OBJECT_STORAGE_SECRET_ACCESS_KEY = 'secret';
  delete process.env.REDIS_URL;

  return { userId: '', orgRoles: {} as Record<string, number> };
});

vi.mock('@cio/utils/constants/lesson-video', () => ({ IS_DIG_DEEPER_ENABLED: true }));

vi.mock('@api/middlewares/auth', () => ({
  authMiddleware: async (
    c: { set: (key: string, value: unknown) => void; json: (body: unknown, status: 401) => Response },
    next: () => Promise<void>
  ) => {
    if (!session.userId) return c.json({ success: false }, 401);

    c.set('user', { id: session.userId });
    c.set('orgRoles', session.orgRoles);
    await next();
  }
}));

import { lessonBlockRouter } from '@api/routes/course/lesson-block';
import { failSavingVideosOf } from './lesson-video-save-failure';
import { lessonDigDeeperRouter } from '@api/routes/course/lesson-dig-deeper';
import { lessonVideoRouter } from '@api/routes/course/lesson-video';
import { assetsRouter } from '@api/routes/organization/assets';
import { libraryVideoRouter } from '@api/routes/organization/library-video';
import { cloneCourse } from '@api/services/course/clone';
import { signReceiptPayload } from '@api/services/lesson-video/receipt';
import { removeVideosOfDeletedLessons } from '@api/services/lesson-video/change';
import { Hono } from '@api/utils/hono';
import { env } from '@cio/core/config/env';
import { db } from '@cio/db/drizzle';
import { deleteLesson } from '@cio/db/queries/lesson';
import { insertOrgEntitlementOverride } from '@cio/db/queries/limits';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const app = new Hono()
  .route('/course/:courseId/lesson', lessonVideoRouter)
  .route('/course/:courseId/lesson/:lessonId/block', lessonBlockRouter)
  .route('/course/:courseId/lesson/:lessonId/dig-deeper', lessonDigDeeperRouter)
  .route('/organization/assets', assetsRouter)
  .route('/organization/library-video', libraryVideoRouter);

interface StoredVideo {
  organizationId: string;
  ownerId: string;
  version: string;
  isPublic: boolean;
}

interface Member {
  id: string;
  organizationId: string;
  roleId: number;
}

interface Course {
  courseId: string;
  lessonId: string;
  tutor: Member;
  student: Member;
}

describe.skipIf(!shouldRun)('Video Maker videos in the media library (database)', () => {
  const service = {
    videos: new Map<string, StoredVideo>(),
    calls: [] as string[],
    removed: [] as string[],
    texts: [] as string[],
    isDown: false,
    whileMaking: null as (() => Promise<void>) | null
  };
  const organizationIds: string[] = [];
  const profileIds: string[] = [];
  let organizationId = '';
  let admin: Member;
  let biology: Course;
  let history: Course;
  let stranger: Course;
  let videoId = '';

  function refuse(status: number, code: string) {
    return Response.json({ error: { code, message: code } }, { status });
  }

  async function generate(body: { organizationId: string; lessonId: string; text: string }) {
    if (service.isDown) return refuse(500, 'INTERNAL');
    if (service.whileMaking) await service.whileMaking();

    service.texts.push(body.text);
    const id = `made-${randomUUID()}`;
    const { organizationId: ofOrganization, lessonId: ownerId } = body;
    service.videos.set(id, { organizationId: ofOrganization, ownerId, version: 'v1', isPublic: false });
    const receipt = {
      videoId: id,
      organizationId: ofOrganization,
      lessonId: ownerId,
      generatedAt: new Date().toISOString(),
      llm: { promptTokens: 1000, completionTokens: 500 },
      tts: { provider: 'voice', characters: 2000 }
    };
    const usageReceipt = { receipt, signature: signReceiptPayload(receipt, 'service-key') };
    const done = { videoId: id, playback: { token: `token-${id}`, theme: 'paper' }, usageReceipt };

    return new Response(`event: done\ndata: ${JSON.stringify(done)}\n\n`, {
      headers: { 'content-type': 'text/event-stream' }
    });
  }

  function serve(url: string, init: RequestInit) {
    const { pathname } = new URL(url);
    const body = init.body ? JSON.parse(String(init.body)) : {};
    service.calls.push(`${init.method} ${pathname}`);

    if (pathname === '/v1/references') {
      service.removed.push(body.lessonId);
      for (const [id, { ownerId }] of service.videos) if (ownerId === body.lessonId) service.videos.delete(id);

      return Response.json({ deleted: true });
    }

    if (pathname === '/v1/generations') return generate(body);

    const [, , , id, action] = pathname.split('/');
    const video = service.videos.get(id);
    if (!video) return refuse(404, 'VIDEO_NOT_FOUND');

    const isOwner = video.organizationId === body.organizationId && video.ownerId === body.lessonId;
    const needsOwner = ['playback', 'copies', 'questions', 'suggestions', 'follow-ups'].includes(action);
    if (needsOwner && !isOwner) return refuse(404, 'VIDEO_NOT_FOUND');
    if (!action) return Response.json({ videoId: id, version: video.version });

    if (action === 'playback') {
      if (body.viewer === 'student' && !video.isPublic) return refuse(410, 'NOTHING_PUBLISHED');

      return Response.json({
        token: `token-${id}`,
        playerUrl: 'https://video.test/p.js',
        expiresAt: 'later',
        posterUrl: `https://video.test/${id}.svg`,
        durationMs: 61_400,
        voice: 'cloud'
      });
    }

    if (action === 'copies') {
      const copyId = `copy-${body.targetId}`;
      service.videos.set(copyId, { ...video, ownerId: body.targetId, isPublic: false });

      return Response.json(
        { videoId: copyId, version: video.version, title: 'Leaves', text: 'Leaves' },
        { status: 201 }
      );
    }

    if (action === 'publish') video.isPublic = true;
    if (action === 'unpublish') video.isPublic = false;
    if (action === 'publish' || action === 'unpublish') return Response.json({ videoId: id, status: action });
    if (action === 'edit-token') return Response.json({ token: `edit-${id}`, expiresAt: 'later' });

    return Response.json({
      answerId: 'a'.repeat(24),
      outcome: 'answered',
      answer: 'They reflect green light.',
      isPartial: false,
      quote: null,
      canExplain: true
    });
  }

  async function weekPasses() {
    const stored = schema.lessonVideoStoredLesson;
    await removeVideosOfDeletedLessons(0);
    const missingSince = new Date(Date.now() - 8 * 24 * 60 * 60_000).toISOString();
    await db
      .update(stored)
      .set({ missingSince })
      .where(and(eq(stored.organizationId, organizationId), isNotNull(stored.missingSince)));
    await removeVideosOfDeletedLessons(0);
  }

  async function addMember(ofOrganization: string, groupId: string | null, roleId: number): Promise<Member> {
    const tag = randomUUID().slice(0, 12);
    const email = `${tag}@library-video.test`;
    const [user] = await db.insert(schema.user).values({ name: tag, email, emailVerified: true }).returning();
    profileIds.push(user.id);
    await db.insert(schema.profile).values({ id: user.id, fullname: tag, username: tag, email });
    await db
      .insert(schema.organizationmember)
      .values({ organizationId: ofOrganization, profileId: user.id, roleId, verified: true, status: 'ACTIVE' });
    if (groupId) await db.insert(schema.groupmember).values({ groupId, profileId: user.id, roleId });

    return { id: user.id, organizationId: ofOrganization, roleId };
  }

  async function addOrganization() {
    const id = randomUUID();
    const label = `library-video-${id.slice(0, 8)}`;
    organizationIds.push(id);
    await db.insert(schema.organization).values({ id, name: label, siteName: label });

    return id;
  }

  async function addCourse(ofOrganization: string): Promise<Course> {
    const slug = randomUUID();
    const [group] = await db.insert(schema.group).values({ name: slug, organizationId: ofOrganization }).returning();
    const [course] = await db
      .insert(schema.course)
      .values({ title: slug, description: '', groupId: group.id, slug, isPublished: true, status: 'ACTIVE' })
      .returning();
    const [lesson] = await db
      .insert(schema.lesson)
      .values({ courseId: course.id, title: 'Leaves', slug, order: 1, isUnlocked: true })
      .returning();
    const tutor = await addMember(ofOrganization, group.id, ROLE.TUTOR);
    const student = await addMember(ofOrganization, group.id, ROLE.STUDENT);

    return { courseId: course.id, lessonId: lesson.id, tutor, student };
  }

  async function addLessonVideo(course: Course, status: 'draft' | 'published' = 'published') {
    const id = `video-${randomUUID()}`;
    const ofOrganization = course.tutor.organizationId;
    service.videos.set(id, {
      organizationId: ofOrganization,
      ownerId: course.lessonId,
      version: 'v1',
      isPublic: status === 'published'
    });
    await db.insert(schema.lessonVideoRef).values({
      organizationId: ofOrganization,
      courseId: course.courseId,
      lessonId: course.lessonId,
      serviceVideoId: id,
      contentHash: 'a'.repeat(64),
      language: 'en',
      status
    });

    return id;
  }

  async function send(as: Member, method: string, path: string, body?: unknown) {
    session.userId = as.id;
    session.orgRoles = { [as.organizationId]: as.roleId };
    const response = await app.request(path, {
      method,
      headers: { 'content-type': 'application/json', 'cio-org-id': as.organizationId },
      ...(body ? { body: JSON.stringify(body) } : {})
    });

    const isStream = response.headers.get('content-type')?.includes('event-stream');

    return { status: response.status, body: isStream ? await response.text() : await response.json() };
  }

  const TEXT = 'Tides rise and fall because the moon pulls the sea.';

  async function videoFromText(as: Member = admin) {
    const { body } = await send(as, 'POST', '/organization/library-video', { title: 'Tides', text: TEXT });

    return body.data.id as string;
  }

  const make = (as: Member, assetId: string, body: object = {}) =>
    send(as, 'POST', `/organization/library-video/${assetId}`, body);

  const lessonPath = (course: Course) => `/course/${course.courseId}/lesson/${course.lessonId}`;
  const addToLibrary = (course: Course, id: string) =>
    send(course.tutor, 'POST', `${lessonPath(course)}/explain-video/library?videoId=${id}`);
  const place = (course: Course, assetId: string) =>
    send(course.tutor, 'POST', `${lessonPath(course)}/block`, {
      type: 'lesson_video',
      data: { language: 'en', assetId }
    });
  const change = (as: Member, assetId: string, action: string) =>
    send(as, 'POST', `/organization/library-video/${assetId}/${action}`);

  async function libraryVideo() {
    const { body } = await addToLibrary(biology, videoId);

    return body.data.assetId as string;
  }

  async function tokenSeenBy(as: Member, course: Course) {
    const { body } = await send(as, 'GET', `${lessonPath(course)}/block`);

    return body.data.find((block: { type: string }) => block.type === 'lesson_video')?.data.playback?.token;
  }

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([
        { id: ROLE.ADMIN, type: 'ADMIN' },
        { id: ROLE.TUTOR, type: 'TUTOR' },
        { id: ROLE.STUDENT, type: 'STUDENT' }
      ])
      .onConflictDoNothing();
    vi.stubEnv('LESSON_VIDEO_SERVICE_URL', 'https://video.test');
    vi.stubEnv('LESSON_VIDEO_SERVICE_KEY', 'service-key');
    vi.stubEnv('LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS', '1500');
    vi.stubEnv('LESSON_VIDEO_DELETE_WITH_LESSON', 'true');
    vi.stubEnv('RAILWAY_ENVIRONMENT_NAME', '');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => serve(url, init))
    );
  });

  beforeEach(async () => {
    env.PUBLIC_IS_SELFHOSTED = 'true';
    organizationId = await addOrganization();
    admin = await addMember(organizationId, null, ROLE.ADMIN);
    biology = await addCourse(organizationId);
    history = await addCourse(organizationId);
    stranger = await addCourse(await addOrganization());
    videoId = await addLessonVideo(biology);
    service.calls = [];
    service.removed = [];
    service.texts = [];
    service.isDown = false;
    service.whileMaking = null;
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    const groups = db
      .select({ id: schema.group.id })
      .from(schema.group)
      .where(inArray(schema.group.organizationId, organizationIds));
    const courses = db
      .select({ id: schema.course.id })
      .from(schema.course)
      .where(inArray(schema.course.groupId, groups));
    await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courses));
    await db.delete(schema.course).where(inArray(schema.course.groupId, groups));
    await db.delete(schema.groupmember).where(inArray(schema.groupmember.profileId, profileIds));
    await db.delete(schema.group).where(inArray(schema.group.organizationId, organizationIds));
    await db
      .delete(schema.organizationmember)
      .where(inArray(schema.organizationmember.organizationId, organizationIds));
    await db.delete(schema.aiTokenUsage).where(inArray(schema.aiTokenUsage.orgId, organizationIds));
    await db.delete(schema.organizationPlan).where(inArray(schema.organizationPlan.orgId, organizationIds));
    await db.delete(schema.organization).where(inArray(schema.organization.id, organizationIds));
    await db.delete(schema.profile).where(inArray(schema.profile.id, profileIds));
    await db.delete(schema.user).where(inArray(schema.user.id, profileIds));
  });

  it('is shown in another course without a second generation or a charge', async () => {
    const added = await addToLibrary(biology, videoId);
    expect(added.status).toBe(201);
    expect((await place(history, added.body.data.assetId)).status).toBe(201);

    expect(await tokenSeenBy(history.student, history)).toBe(`token-copy-${added.body.data.assetId}`);
    expect(service.calls).not.toContain('POST /v1/generations');
    const charges = schema.lessonVideoCharge;
    expect(await db.select().from(charges).where(eq(charges.organizationId, organizationId))).toEqual([]);
    const usage = schema.aiTokenUsage;
    expect(await db.select().from(usage).where(eq(usage.orgId, organizationId))).toEqual([]);
  });

  it('is one entry when the same version is added again, also at the same moment, and a second after an edit', async () => {
    const together = await Promise.all([addToLibrary(biology, videoId), addToLibrary(biology, videoId)]);
    const again = await addToLibrary(biology, videoId);
    const ids = [...together, again].map(({ body }) => body.data.assetId);
    expect(new Set(ids).size).toBe(1);
    expect(again.status).toBe(200);

    service.videos.get(videoId)!.version = 'v2';
    const edited = await addToLibrary(biology, videoId);
    expect(edited.status).toBe(201);
    expect(edited.body.data.assetId).not.toBe(ids[0]);
  });

  it('leaves no unused copy when many add the same version at once', async () => {
    const added = await Promise.all(Array.from({ length: 12 }, () => addToLibrary(biology, videoId)));
    const [assetId, ...others] = new Set(added.map(({ body }) => body.data.assetId));
    expect(others).toEqual([]);

    const copies = [...service.videos.values()].filter((video) => video.organizationId === organizationId);
    expect(copies.map(({ ownerId }) => ownerId).sort()).toEqual([assetId, biology.lessonId].sort());
    const stored = schema.lessonVideoStoredLesson;
    const noted = await db.select().from(stored).where(eq(stored.organizationId, organizationId));
    expect(noted.map(({ lessonId }) => lessonId)).toEqual([assetId]);
  });

  it('is never deleted from under a lesson that places it at the same moment', async () => {
    for (let round = 0; round < 25; round += 1) {
      service.videos.get(videoId)!.version = `v${round + 2}`;
      const assetId = await libraryVideo();
      const [placed, deleted] = await Promise.all([
        place(history, assetId),
        sleep(round % 5).then(() => send(admin, 'DELETE', `/organization/assets/${assetId}`))
      ]);

      expect([placed.status, deleted.status]).toEqual(placed.status === 201 ? [201, 409] : [400, 200]);
    }
  });

  it('is listed with its picture, length and status, and a student gets no picture of a draft', async () => {
    const assetId = await libraryVideo();
    const read = async (as: Member) => (await send(as, 'GET', `/organization/assets/${assetId}`)).body.data;
    expect(await read(biology.tutor)).toMatchObject({
      provider: 'video_maker',
      title: 'Leaves',
      thumbnailUrl: `https://video.test/copy-${assetId}.svg`,
      durationSeconds: 61,
      videoMaker: { status: 'published', language: 'en' }
    });

    await change(admin, assetId, 'unpublish');
    expect((await read(admin)).thumbnailUrl).not.toBeNull();
    expect((await read(biology.student)).thumbnailUrl).toBeNull();
  });

  it('stays a draft when the video of the lesson is one', async () => {
    const draftId = await addLessonVideo(history, 'draft');
    const { body } = await addToLibrary(history, draftId);
    await place(biology, body.data.assetId);

    expect(await tokenSeenBy(biology.student, biology)).toBeUndefined();
    expect(await tokenSeenBy(biology.tutor, biology)).toBe(`token-copy-${body.data.assetId}`);
  });

  it('disappears for students of every lesson when it is unpublished, and leaves the first lesson alone', async () => {
    const assetId = await libraryVideo();
    await place(history, assetId);
    await send(biology.tutor, 'POST', `${lessonPath(biology)}/explain-video/attach?language=en`);

    expect((await change(admin, assetId, 'unpublish')).status).toBe(200);
    expect(await tokenSeenBy(history.student, history)).toBeUndefined();
    expect(await tokenSeenBy(biology.student, biology)).toBe(`token-${videoId}`);
  });

  it('can be opened and changed by admins and tutors only, and never by another organization', async () => {
    const assetId = await libraryVideo();
    const paths = [
      ['GET', ''],
      ['POST', '/approve'],
      ['POST', '/unpublish'],
      ['POST', '/edit-token'],
      ['POST', '/voice'],
      ['PATCH', '/settings']
    ];

    for (const [method, action] of paths) {
      const path = `/organization/library-video/${assetId}${action}`;
      const body = method === 'PATCH' ? { voice: true } : undefined;
      expect((await send(history.student, method, path, body)).status, `student ${action}`).toBe(403);
      expect((await send(stranger.tutor, method, path, body)).status, `stranger ${action}`).toBe(404);
      const claimed = { ...stranger.tutor, organizationId };
      session.userId = claimed.id;
      session.orgRoles = { [stranger.tutor.organizationId]: ROLE.ADMIN };
      const spoofed = await app.request(path, {
        method,
        headers: { 'content-type': 'application/json', 'cio-org-id': organizationId },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
      expect(spoofed.status, `spoofed ${action}`).toBe(403);
    }

    expect((await send(history.tutor, 'GET', `/organization/library-video/${assetId}`)).status).toBe(200);
    expect((await send(history.student, 'POST', `${lessonPath(biology)}/explain-video/library`)).status).toBe(403);
  });

  it('cannot be placed by another organization, and an uploaded video cannot take its place', async () => {
    const assetId = await libraryVideo();
    expect((await place(stranger, assetId)).status).toBe(400);

    const [upload] = await db
      .insert(schema.asset)
      .values({ organizationId, kind: 'video', provider: 'upload', storageKey: randomUUID() })
      .returning();
    expect((await place(history, upload.id)).status).toBe(400);

    const asUpload = await send(history.tutor, 'POST', `${lessonPath(history)}/block`, {
      type: 'video',
      data: { type: 'upload', link: 'https://video.test/a.mp4', assetId }
    });
    expect(asUpload.status).toBe(400);
  });

  it('is refused by the routes of the lesson it came from and of any other', async () => {
    const assetId = await libraryVideo();
    const path = `${lessonPath(biology)}/explain-video/approve?videoId=copy-${assetId}`;

    expect((await send(biology.tutor, 'POST', path)).status).toBe(404);
  });

  it('is not deleted while a lesson shows it, and names that lesson', async () => {
    const assetId = await libraryVideo();
    const placed = await place(history, assetId);
    expect((await send(admin, 'DELETE', `/organization/assets/${assetId}`)).status).toBe(409);

    const usage = await send(admin, 'GET', `/organization/assets/${assetId}/usage`);
    expect(usage.body.data.usages.map(({ targetId }: { targetId: string }) => targetId)).toEqual([history.lessonId]);

    await send(history.tutor, 'DELETE', `${lessonPath(history)}/block/placements/${placed.body.data.placementId}`);
    expect((await send(admin, 'DELETE', `/organization/assets/${assetId}`)).status).toBe(200);
  });

  it('says in plain words which lesson and course still show it', async () => {
    const assetId = await libraryVideo();
    await place(history, assetId);
    const remove = () => send(admin, 'DELETE', `/organization/assets/${assetId}`);
    const courseTitle = async ({ courseId }: Course) =>
      (await db.select().from(schema.course).where(eq(schema.course.id, courseId)))[0].title;
    const inHistory = `the lesson “Leaves” of the course “${await courseTitle(history)}”`;

    expect(await remove()).toMatchObject({
      status: 409,
      body: {
        code: 'ASSET_IN_USE',
        error: `This video is still used in ${inHistory}. Remove it there first, then delete it.`
      }
    });

    await db.insert(schema.assetUsage).values({
      organizationId,
      assetId,
      targetType: 'lesson',
      targetId: stranger.lessonId,
      slotType: 'lesson_video'
    });
    const { error } = (await remove()).body;
    expect(error).toContain(inHistory);
    expect(error).toContain('another lesson');
    expect(error).not.toContain(await courseTitle(stranger));

    const usage = await send(admin, 'GET', `/organization/assets/${assetId}/usage`);
    const elsewhere = usage.body.data.usages.find(
      ({ targetId }: { targetId: string }) => targetId === stranger.lessonId
    );
    expect(elsewhere).toMatchObject({ courseId: null, targetTitle: null, courseTitle: null });
  });

  it('is deleted when only a deleted course still shows it', async () => {
    const assetId = await libraryVideo();
    await place(history, assetId);
    await db.update(schema.course).set({ status: 'DELETED' }).where(eq(schema.course.id, history.courseId));

    expect((await send(admin, 'DELETE', `/organization/assets/${assetId}`)).status).toBe(200);
  });

  it('outlives its first lesson, and its files go a week after the entry itself is deleted', async () => {
    await db.insert(schema.lessonVideoStoredLesson).values({ organizationId, lessonId: biology.lessonId });
    const assetId = await libraryVideo();
    await place(history, assetId);
    await deleteLesson(biology.lessonId);
    await weekPasses();

    expect(service.removed).toContain(biology.lessonId);
    expect(service.removed).not.toContain(assetId);
    expect(await tokenSeenBy(history.student, history)).toBe(`token-copy-${assetId}`);

    await db.delete(schema.asset).where(eq(schema.asset.id, assetId));
    await weekPasses();
    expect(service.removed).toContain(assetId);
  });

  it('keeps the questions of each video in a lesson apart, and asks only about a video the lesson shows', async () => {
    const assetId = await libraryVideo();
    await place(biology, assetId);
    await db.insert(schema.lessonVideoQuestionSetting).values({ courseId: biology.courseId, enabled: true });
    await db.insert(schema.lessonVideoQuestionSetting).values({ courseId: history.courseId, enabled: true });
    const question = { question: 'Why are leaves green?', sceneIndex: 0, segmentIndex: 0, positionMs: 0 };
    const ask = (course: Course, about?: string) =>
      send(course.student, 'POST', `${lessonPath(course)}/dig-deeper/questions`, { ...question, assetId: about });
    const listed = async (query: string) =>
      (await send(biology.student, 'GET', `${lessonPath(biology)}/dig-deeper${query}`)).body.data.questions;

    expect((await ask(biology, assetId)).status).toBe(200);
    expect(await listed(`?assetId=${assetId}`)).toHaveLength(1);
    expect(await listed('')).toHaveLength(0);
    expect((await ask(biology)).status).toBe(200);
    expect(await listed('')).toHaveLength(1);
    expect((await ask(history, assetId)).status).toBe(404);
  });

  it('is shown by a copy of the course in the same organization, and by none in another', async () => {
    const assetId = await libraryVideo();
    await place(history, assetId);
    const shownBy = async (ofOrganization: string) => {
      const copy = await cloneCourse(history.courseId, {
        title: randomUUID(),
        slug: randomUUID(),
        userId: admin.id,
        organizationId: ofOrganization
      });
      const [lesson] = await db.select().from(schema.lesson).where(eq(schema.lesson.courseId, copy.id));
      const usages = schema.assetUsage;

      return db.select().from(usages).where(eq(usages.targetId, lesson.id));
    };

    expect(await shownBy(organizationId)).toMatchObject([{ assetId, slotType: 'lesson_video_maker' }]);
    expect(await shownBy(stranger.tutor.organizationId)).toEqual([]);
  });

  it('is made from own text, charged once without a course, and shown in any lesson', async () => {
    const assetId = await videoFromText(biology.tutor);
    await make(biology.tutor, assetId);
    const again = await make(admin, assetId);

    expect(service.texts).toEqual([`Tides\n\n${TEXT}`]);
    expect(again.body).toContain('"cached":true');
    const charges = schema.lessonVideoCharge;
    const charged = await db.select().from(charges).where(eq(charges.organizationId, organizationId));
    expect(charged).toMatchObject([{ courseId: null, lessonId: assetId, chargedVoiceCharacters: 2000 }]);
    const usage = schema.aiTokenUsage;
    const used = await db.select().from(usage).where(eq(usage.orgId, organizationId));
    expect(used).toHaveLength(2);

    await place(biology, assetId);
    await place(history, assetId);
    expect(await tokenSeenBy(history.student, history)).toBeUndefined();
    await change(admin, assetId, 'approve');
    expect(await tokenSeenBy(history.student, history)).toMatch(/^token-made-/);
    expect(await tokenSeenBy(biology.student, biology)).toMatch(/^token-made-/);
  });

  it('keeps the text when making the video fails, and charges nothing', async () => {
    const assetId = await videoFromText();
    service.isDown = true;
    expect((await make(admin, assetId)).status).toBeGreaterThanOrEqual(500);

    const entry = await send(admin, 'GET', `/organization/assets/${assetId}`);
    expect(entry.body.data).toMatchObject({ title: 'Tides', videoMaker: { status: 'not_made' } });
    const missing = await send(admin, 'GET', `/organization/library-video/${assetId}`);
    expect(missing).toMatchObject({ status: 404, body: { playerOrigin: 'https://video.test' } });

    service.isDown = false;
    expect((await make(admin, assetId)).body).toContain('event: done');
  });

  it('cleans up the files when the entry is deleted while its video is being made', async () => {
    const assetId = await videoFromText();
    service.whileMaking = async () => {
      await db.delete(schema.asset).where(eq(schema.asset.id, assetId));
    };
    expect((await make(admin, assetId)).body).not.toContain('event: done');
    service.whileMaking = null;

    await weekPasses();
    expect(service.removed).toContain(assetId);
  });

  it('keeps the public video for students until one made again is published', async () => {
    const assetId = await videoFromText();
    await make(admin, assetId);
    await change(admin, assetId, 'approve');
    await place(history, assetId);
    const before = await tokenSeenBy(history.student, history);

    await make(admin, assetId, { force: true });
    expect(await tokenSeenBy(history.student, history)).toBe(before);
    const entry = await send(admin, 'GET', `/organization/assets/${assetId}`);
    expect(entry.body.data.videoMaker.status).toBe('published');
    await change(admin, assetId, 'approve');
    expect(await tokenSeenBy(history.student, history)).not.toBe(before);
  });

  it('takes text with zero bytes, and refuses pictures alone with a reason that fits', async () => {
    const path = '/organization/library-video';
    const pasted = await send(admin, 'POST', path, { title: 'Ti\0des', text: `${TEXT}\0` });
    expect(pasted).toMatchObject({ status: 201, body: { data: { title: 'Tides' } } });
    expect((await send(admin, 'POST', path, { title: 'Tides', text: '\0' })).status).toBe(400);

    const pictures = { title: 'Tides', text: '![](https://a.test/1.png)\n\n![Sea](https://a.test/2.png)' };
    const refused = await send(admin, 'POST', path, pictures);
    expect(refused).toMatchObject({ status: 400, body: { field: 'text' } });
    expect(refused.body.error).not.toContain('lesson');
  });

  it('is made by admins and tutors of its organization only, and never from a copied video without text', async () => {
    const own = { title: 'Tides', text: TEXT };
    expect((await send(history.student, 'POST', '/organization/library-video', own)).status).toBe(403);
    expect((await send(admin, 'POST', '/organization/library-video', { title: 'Tides', text: '  ' })).status).toBe(400);

    const assetId = await videoFromText();
    expect((await make(history.student, assetId)).status).toBe(403);
    expect((await make(stranger.tutor, assetId)).status).toBe(404);
    expect((await make(admin, await libraryVideo(), { force: true })).status).toBe(400);
    expect(service.texts).toEqual([]);
  });

  it('leaves a lesson that shows media of another organization editable after that media is deleted', async () => {
    const assetId = await libraryVideo();
    const { body } = await place(history, assetId);
    const elsewhere = await place(stranger, assetId);
    expect(elsewhere.status).toBe(400);

    const own = await send(stranger.tutor, 'POST', `${lessonPath(stranger)}/block`, { type: 'note', data: {} });
    await db
      .update(schema.block)
      .set({ type: 'lesson_video', data: { language: 'en', assetId } })
      .where(eq(schema.block.id, own.body.data.id));
    await send(history.tutor, 'DELETE', `${lessonPath(history)}/block/placements/${body.data.placementId}`);
    expect((await send(admin, 'DELETE', `/organization/assets/${assetId}`)).status).toBe(200);

    const added = await send(stranger.tutor, 'POST', `${lessonPath(stranger)}/block`, { type: 'note', data: {} });
    expect(added.status).toBe(201);
  });

  describe('and the monthly limit', () => {
    const LIMIT = 25;
    const IN_PROGRESS = 'LESSON_VIDEO_IN_PROGRESS';
    const month = async (as: Member = admin) =>
      (await send(as, 'GET', '/organization/library-video')).body.data.monthlyVideos;
    const read = (assetId: string) => send(admin, 'GET', `/organization/library-video/${assetId}`);
    const entryOf = async (assetId: string) =>
      (await send(admin, 'GET', `/organization/assets/${assetId}`)).body.data.videoMaker;

    /** Puts the account on a plan, with nothing but what the plan itself includes. */
    async function setPlan(planName: 'BASIC' | 'STARTER' | 'GROWTH') {
      env.PUBLIC_IS_SELFHOSTED = 'false';
      await db.delete(schema.orgEntitlementOverride).where(eq(schema.orgEntitlementOverride.orgId, organizationId));
      await db.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, organizationId));
      await db.insert(schema.organizationPlan).values({ orgId: organizationId, planName, isActive: true });
    }

    /** Gives the account a number of videos a month, on a plan that has none of its own. */
    async function giveVideos() {
      await setPlan('STARTER');
      await insertOrgEntitlementOverride({
        orgId: organizationId,
        limitKey: 'lessonVideos',
        amount: LIMIT,
        expiresAt: null,
        note: 'library-video'
      });
    }

    async function addMade(howMany: number) {
      const now = new Date().toISOString();
      const place = {
        accountOrgId: organizationId,
        organizationId,
        userId: admin.id,
        lessonId: biology.lessonId,
        language: 'en'
      };
      const made = { ...place, startedAt: now, madeAt: now };
      await db.insert(schema.lessonVideoUse).values(Array.from({ length: howMany }, () => made));
    }

    /** Has the service wait with its answer until the returned function is called. */
    async function startMaking(assetId: string, body: object = {}) {
      let finish = () => {};
      let isAsked = false;
      const finished = new Promise<void>((resolve) => (finish = resolve));
      service.whileMaking = async () => {
        isAsked = true;
        await finished;
      };
      const making = make(admin, assetId, body);
      await vi.waitFor(() => expect(isAsked).toBe(true));
      service.whileMaking = null;

      return async () => {
        finish();

        return making;
      };
    }

    beforeEach(() => giveVideos());

    it('has no number on a plan that includes Video Maker', async () => {
      await setPlan('GROWTH');
      await addMade(1_000);
      const assetId = await videoFromText();

      expect((await make(admin, assetId)).body).toContain('event: done');
      expect(await month()).toMatchObject({ used: 1_001, limit: null });
      expect((await read(assetId)).body.data.monthlyVideos).toMatchObject({ limit: null });
    });

    it('counts a video from own text and one made again, and neither a replay, a copy nor placing it', async () => {
      const assetId = await videoFromText();
      expect((await month()).used).toBe(0);

      await make(admin, assetId);
      expect(await month()).toMatchObject({ used: 1, limit: LIMIT });
      await make(admin, assetId);
      await place(biology, assetId);
      await place(history, await libraryVideo());
      expect((await month()).used).toBe(1);

      await make(admin, assetId, { force: true });
      expect((await month()).used).toBe(2);
      expect((await read(assetId)).body.data.monthlyVideos).toMatchObject({ used: 2, limit: LIMIT });
    });

    it('refuses at the limit and on a plan without Video Maker, before the service is asked', async () => {
      await addMade(LIMIT);
      const assetId = await videoFromText();
      expect(await make(admin, assetId)).toMatchObject({ status: 403, body: { code: 'LESSON_VIDEO_MONTHLY_LIMIT' } });

      await setPlan('BASIC');
      expect(await make(admin, assetId)).toMatchObject({ status: 403, body: { code: 'UPGRADE_REQUIRED' } });
      expect((await read(assetId)).body.monthlyVideos).toMatchObject({ used: 2, limit: 2, trial: {} });
      expect(service.texts).toEqual([]);
    });

    it('answers a repeat of one regeneration with its video', async () => {
      const assetId = await videoFromText();
      const again = { force: true, regenerationKey: randomUUID() };
      await make(admin, assetId, again);

      expect((await make(admin, assetId, again)).body).toContain('"cached":true');
      expect((await month()).used).toBe(1);
    });

    it('is made once at a time, and says so while it is made', async () => {
      const assetId = await videoFromText();
      const other = await videoFromText();
      const finish = await startMaking(assetId);

      for (const body of [{}, { theme: 'chalkboard' }, { force: true }]) {
        expect(await make(biology.tutor, assetId, body)).toMatchObject({ status: 409, body: { code: IN_PROGRESS } });
      }
      expect((await read(assetId)).body.languagesBeingMade).toEqual(['en']);
      expect(await entryOf(assetId)).toEqual({ status: 'not_made', language: 'en', isBeingMade: true });
      expect(await entryOf(other)).toMatchObject({ isBeingMade: false });
      expect((await make(admin, other)).body).toContain('event: done');

      await finish();
      expect((await read(assetId)).body.data.languagesBeingMade).toEqual([]);
      expect(await entryOf(assetId)).toEqual({ status: 'draft', language: 'en', isBeingMade: false });
      expect((await month()).used).toBe(2);
    });

    it('is named as being made also when the service cannot return the old video', async () => {
      const assetId = await videoFromText();
      await make(admin, assetId);
      const old = (await read(assetId)).body.data.videoId;
      const finish = await startMaking(assetId, { force: true });
      vi.mocked(fetch).mockImplementationOnce(async () => refuse(500, 'INTERNAL'));

      expect(await read(assetId)).toMatchObject({
        status: 502,
        body: { success: false, videoId: old, languagesBeingMade: ['en'] }
      });

      await finish();
      expect((await read(assetId)).body.data).toMatchObject({ languagesBeingMade: [] });
      expect((await read(assetId)).body.data.videoId).not.toBe(old);
    });

    it('charges nothing for a video that could not be saved, and once for the next one', async () => {
      const assetId = await videoFromText();
      const charges = () =>
        db.select().from(schema.lessonVideoCharge).where(eq(schema.lessonVideoCharge.lessonId, assetId));
      const repair = await failSavingVideosOf(organizationId);

      try {
        expect((await make(admin, assetId, { force: true })).body).toContain('event: error');
        expect(await charges()).toEqual([]);
      } finally {
        await repair();
      }

      expect((await make(admin, assetId, { force: true })).body).toContain('event: done');
      expect(await charges()).toHaveLength(1);
      expect((await month()).used).toBe(1);
    });

    it('is finished, counted and charged once when the teacher leaves', async () => {
      const assetId = await videoFromText();
      let finish = () => {};
      const finished = new Promise<void>((resolve) => (finish = resolve));
      let isAsked = false;
      vi.mocked(fetch).mockImplementationOnce(async (url, init) => {
        const answer = await serve(String(url), init!);
        const done = await answer.text();

        return new Response(
          new ReadableStream({
            async start(controller) {
              controller.enqueue(new TextEncoder().encode('event: op\ndata: {}\n\n'));
              isAsked = true;
              await finished;
              controller.enqueue(new TextEncoder().encode(done));
              controller.close();
            }
          })
        );
      });
      session.userId = admin.id;
      session.orgRoles = { [organizationId]: ROLE.ADMIN };
      const response = await app.request(`/organization/library-video/${assetId}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cio-org-id': organizationId },
        body: '{}'
      });
      const reader = response.body!.getReader();
      await reader.read();
      expect(isAsked).toBe(true);
      await reader.cancel();
      expect(await make(admin, assetId, { force: true })).toMatchObject({ status: 409, body: { code: IN_PROGRESS } });

      finish();
      await vi.waitFor(async () => expect((await entryOf(assetId)).status).toBe('draft'));
      await vi.waitFor(async () => {
        const charges = schema.lessonVideoCharge;
        const charged = await db.select().from(charges).where(eq(charges.organizationId, organizationId));
        expect(charged).toMatchObject([{ lessonId: assetId, chargedVoiceCharacters: 2000 }]);
      });
      expect((await month()).used).toBe(1);
      expect(service.texts).toHaveLength(1);
    });

    it('counts a video whose entry was deleted while it was made, and still cleans up its files', async () => {
      const assetId = await videoFromText();
      const finish = await startMaking(assetId);
      await db.delete(schema.asset).where(eq(schema.asset.id, assetId));
      expect((await finish()).body).not.toContain('event: done');

      expect((await month()).used).toBe(1);
      const charge = schema.lessonVideoCharge;
      expect(await db.select().from(charge).where(eq(charge.lessonId, assetId))).toHaveLength(1);
      await weekPasses();
      expect(service.removed).toContain(assetId);
    });

    it('is shown to admins and tutors of the organization only', async () => {
      const path = '/organization/library-video';
      expect((await send(biology.tutor, 'GET', path)).status).toBe(200);
      expect((await send(history.student, 'GET', path)).status).toBe(403);
      session.userId = stranger.tutor.id;
      session.orgRoles = { [stranger.tutor.organizationId]: ROLE.TUTOR };
      expect((await app.request(path, { headers: { 'cio-org-id': organizationId } })).status).toBe(403);
    });
  });
});

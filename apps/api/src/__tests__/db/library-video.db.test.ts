import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => {
  process.env.OBJECT_STORAGE_ENDPOINT = 'https://storage.test';
  process.env.OBJECT_STORAGE_ACCESS_KEY_ID = 'key';
  process.env.OBJECT_STORAGE_SECRET_ACCESS_KEY = 'secret';
  delete process.env.REDIS_URL;

  return { userId: '', orgRoles: {} as Record<string, number> };
});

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
import { lessonDigDeeperRouter } from '@api/routes/course/lesson-dig-deeper';
import { lessonVideoRouter } from '@api/routes/course/lesson-video';
import { assetsRouter } from '@api/routes/organization/assets';
import { libraryVideoRouter } from '@api/routes/organization/library-video';
import { cloneCourse } from '@api/services/course/clone';
import { removeVideosOfDeletedLessons } from '@api/services/lesson-video/change';
import { Hono } from '@api/utils/hono';
import { db } from '@cio/db/drizzle';
import { deleteLesson } from '@cio/db/queries/lesson';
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
  const service = { videos: new Map<string, StoredVideo>(), calls: [] as string[], removed: [] as string[] };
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

  function serve(url: string, init: RequestInit) {
    const { pathname } = new URL(url);
    const body = init.body ? JSON.parse(String(init.body)) : {};
    service.calls.push(`${init.method} ${pathname}`);

    if (pathname === '/v1/references') {
      service.removed.push(body.lessonId);

      return Response.json({ deleted: true });
    }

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

    return { status: response.status, body: await response.json() };
  }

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
    organizationId = await addOrganization();
    admin = await addMember(organizationId, null, ROLE.ADMIN);
    biology = await addCourse(organizationId);
    history = await addCourse(organizationId);
    stranger = await addCourse(await addOrganization());
    videoId = await addLessonVideo(biology);
    service.calls = [];
    service.removed = [];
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

  it('outlives its first lesson, and its files go a week after the entry itself is deleted', async () => {
    const stored = schema.lessonVideoStoredLesson;
    const weekPasses = async () => {
      await removeVideosOfDeletedLessons(0);
      const missingSince = new Date(Date.now() - 8 * 24 * 60 * 60_000).toISOString();
      await db
        .update(stored)
        .set({ missingSince })
        .where(and(eq(stored.organizationId, organizationId), isNotNull(stored.missingSince)));
      await removeVideosOfDeletedLessons(0);
    };
    await db.insert(stored).values({ organizationId, lessonId: biology.lessonId });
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
});

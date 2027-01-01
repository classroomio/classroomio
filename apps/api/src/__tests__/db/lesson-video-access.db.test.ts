import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { lessonVideoRouter } from '@api/routes/course/lesson-video';
import { signReceiptPayload } from '@api/services/lesson-video/receipt';
import { Hono } from '@api/utils/hono';
import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const ROUTES: { method: string; path: string; body?: unknown }[] = [
  { method: 'POST', path: '', body: { language: 'en' } },
  { method: 'GET', path: '' },
  { method: 'POST', path: '/approve' },
  { method: 'POST', path: '/unpublish' },
  { method: 'POST', path: '/edit-token' },
  { method: 'POST', path: '/voice' },
  { method: 'PATCH', path: '/settings', body: { voice: false } },
  { method: 'POST', path: '/attach' },
  { method: 'DELETE', path: '' }
];

type Session = { set: (key: 'user' | 'session', value: unknown) => void };

let signedInAs = '';

const app = new Hono()
  .use('*', async (c, next) => {
    if (signedInAs) {
      (c as unknown as Session).set('user', { id: signedInAs });
      (c as unknown as Session).set('session', { id: 'session' });
    }

    await next();
  })
  .route('/course/:courseId/lesson', lessonVideoRouter);

describe.skipIf(!shouldRun)('who may use a lesson video (database)', () => {
  const organizationIds: string[] = [];
  const profileIds: string[] = [];
  const service = vi.fn(async (_url: string) => Response.json({ token: 'token', videoId: 'video' }));

  async function addSchool() {
    const organizationId = randomUUID();
    const label = `video-access-${organizationId.slice(0, 8)}`;
    organizationIds.push(organizationId);
    await db.insert(schema.organization).values({ id: organizationId, name: label, siteName: label });
    const [group] = await db.insert(schema.group).values({ name: label, organizationId }).returning();
    const [course] = await db
      .insert(schema.course)
      .values({ title: label, description: '', groupId: group.id, slug: label, isPublished: true, status: 'ACTIVE' })
      .returning();
    const [lesson] = await db
      .insert(schema.lesson)
      .values({ courseId: course.id, title: 'Leaves', slug: label, order: 1, isUnlocked: true })
      .returning();
    const serviceVideoId = `video-${lesson.id}`;
    await db.insert(schema.lessonVideoRef).values({
      organizationId,
      courseId: course.id,
      lessonId: lesson.id,
      serviceVideoId,
      contentHash: 'a'.repeat(64),
      language: 'en',
      status: 'published'
    });

    async function addMember(roleId: number, isInCourse: boolean) {
      const tag = randomUUID().slice(0, 12);
      const email = `${tag}@video-access.test`;
      const [user] = await db.insert(schema.user).values({ name: tag, email, emailVerified: true }).returning();
      profileIds.push(user.id);
      await db.insert(schema.profile).values({ id: user.id, fullname: tag, username: tag, email });
      await db
        .insert(schema.organizationmember)
        .values({ organizationId, profileId: user.id, roleId, verified: true, status: 'ACTIVE' });
      if (isInCourse) await db.insert(schema.groupmember).values({ groupId: group.id, profileId: user.id, roleId });

      return user.id;
    }

    const tutor = await addMember(ROLE.TUTOR, true);
    const student = await addMember(ROLE.STUDENT, true);
    const admin = await addMember(ROLE.ADMIN, false);
    const tutorElsewhere = await addMember(ROLE.TUTOR, false);

    return { courseId: course.id, lessonId: lesson.id, serviceVideoId, tutor, student, admin, tutorElsewhere };
  }

  type School = Awaited<ReturnType<typeof addSchool>>;
  let school: School;
  let otherSchool: School;

  async function statusOf(userId: string, route: (typeof ROUTES)[number], courseId: string, lessonId: string) {
    signedInAs = userId;
    const response = await app.request(`/course/${courseId}/lesson/${lessonId}/explain-video${route.path}`, {
      method: route.method,
      ...(route.body ? { body: JSON.stringify(route.body), headers: { 'content-type': 'application/json' } } : {})
    });

    return response.status;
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
    vi.stubGlobal('fetch', service);
    school = await addSchool();
    otherSchool = await addSchool();
  });

  beforeEach(() => {
    service.mockClear();
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    const courseIds = [school.courseId, otherSchool.courseId];
    await db.delete(schema.aiTokenUsage).where(inArray(schema.aiTokenUsage.orgId, organizationIds));
    await db.delete(schema.lessonVideoCharge).where(inArray(schema.lessonVideoCharge.organizationId, organizationIds));
    await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
    await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    await db.delete(schema.groupmember).where(inArray(schema.groupmember.profileId, profileIds));
    await db.delete(schema.group).where(inArray(schema.group.organizationId, organizationIds));
    await db
      .delete(schema.organizationmember)
      .where(inArray(schema.organizationmember.organizationId, organizationIds));
    await db.delete(schema.organization).where(inArray(schema.organization.id, organizationIds));
    await db.delete(schema.profile).where(inArray(schema.profile.id, profileIds));
    await db.delete(schema.user).where(inArray(schema.user.id, profileIds));
  });

  it.each(ROUTES)('$method explain-video$path refuses everyone outside the course team', async (route) => {
    const { courseId, lessonId } = school;

    expect(await statusOf('', route, courseId, lessonId)).toBe(401);
    expect(await statusOf(school.student, route, courseId, lessonId)).toBe(403);
    expect(await statusOf(school.tutorElsewhere, route, courseId, lessonId)).toBe(403);
    expect(await statusOf(otherSchool.tutor, route, courseId, lessonId)).toBe(403);
    expect(await statusOf(otherSchool.admin, route, courseId, lessonId)).toBe(403);
    expect(service).not.toHaveBeenCalled();
  });

  it.each(ROUTES)('$method explain-video$path refuses a lesson of another school', async (route) => {
    expect(await statusOf(school.tutor, route, school.courseId, otherSchool.lessonId)).toBe(404);
    expect(service).not.toHaveBeenCalled();
  });

  it.each(['/approve', '/unpublish', '/voice'])(
    'POST explain-video%s refuses the video of another school',
    async (path) => {
      const route = { method: 'POST', path: `${path}?videoId=${otherSchool.serviceVideoId}` };

      expect(await statusOf(school.tutor, route, school.courseId, school.lessonId)).toBe(404);
      expect(service).not.toHaveBeenCalled();
    }
  );

  it('PATCH explain-video/settings refuses the video of another school', async () => {
    const route = { method: 'PATCH', path: `/settings?videoId=${otherSchool.serviceVideoId}`, body: { voice: false } };

    expect(await statusOf(school.tutor, route, school.courseId, school.lessonId)).toBe(404);
  });

  it('saves the settings on the video they name, not on a newer one', async () => {
    const { courseId, lessonId, serviceVideoId, tutor } = school;
    const newerVideoId = `${serviceVideoId}-newer`;
    const refs = schema.lessonVideoRef;
    const [{ id, createdAt, ...shown }] = await db.select().from(refs).where(eq(refs.serviceVideoId, serviceVideoId));
    await db.insert(refs).values({ ...shown, serviceVideoId: newerVideoId, status: 'draft' });
    const voiceOf = async (videoId: string) => {
      const [ref] = await db.select().from(refs).where(eq(refs.serviceVideoId, videoId));

      return ref.voiceEnabled;
    };
    const save = (voice: boolean) => ({
      method: 'PATCH',
      path: `/settings?videoId=${serviceVideoId}`,
      body: { voice }
    });

    try {
      expect(await statusOf(tutor, save(false), courseId, lessonId)).toBe(200);
      expect(await voiceOf(serviceVideoId)).toBe(false);
      expect(await voiceOf(newerVideoId)).toBe(true);
    } finally {
      await statusOf(tutor, save(true), courseId, lessonId);
      await db.delete(refs).where(eq(refs.serviceVideoId, newerVideoId));
    }
  });

  it('lets a tutor of the course and an admin of the school in', async () => {
    const read = { method: 'GET', path: '' };

    expect(await statusOf(school.tutor, read, school.courseId, school.lessonId)).toBe(200);
    expect(await statusOf(school.admin, read, school.courseId, school.lessonId)).toBe(200);
  });

  it('charges the studio voice even when the teacher leaves before it is made', async () => {
    const { courseId, lessonId, serviceVideoId: videoId } = school;
    const [{ organizationId }] = await db
      .select()
      .from(schema.lessonVideoRef)
      .where(eq(schema.lessonVideoRef.serviceVideoId, videoId));
    const payload = {
      v: 1,
      videoId,
      organizationId,
      lessonId,
      generatedAt: '2026-12-27T09:00:00.000Z',
      llm: { provider: 'example', model: 'example', promptTokens: 100, completionTokens: 0 },
      tts: { provider: 'example', model: 'example', characters: 1000 }
    };
    const usageReceipt = { receipt: payload, signature: signReceiptPayload(payload, 'service-key') };
    let voice = 'browser';
    let finishVoice = () => {};
    const voiceMade = new Promise<void>((resolve) => (finishVoice = resolve));
    const voiceStream = new ReadableStream<Uint8Array>({
      async start(controller) {
        await voiceMade;
        voice = 'cloud';
        const frame = `event: done\ndata: ${JSON.stringify({ videoId, usageReceipt })}\n\n`;
        controller.enqueue(new TextEncoder().encode(frame));
        controller.close();
      }
    });
    service.mockImplementation(async (url) =>
      url.endsWith('/voice') ? new Response(voiceStream) : Response.json({ token: 'token', voice })
    );
    const readVoiceCharge = async () => {
      const [charge] = await db
        .select()
        .from(schema.lessonVideoCharge)
        .where(eq(schema.lessonVideoCharge.serviceVideoId, videoId));

      return charge?.chargedVoiceCharacters;
    };

    signedInAs = school.tutor;
    const response = await app.request(`/course/${courseId}/lesson/${lessonId}/explain-video/voice`, {
      method: 'POST'
    });
    await response.body?.cancel();
    finishVoice();

    await vi.waitFor(async () => expect(await readVoiceCharge()).toBe(1000), { timeout: 5_000 });
  });

  it('changed nothing for anyone it refused', async () => {
    const refs = await db
      .select({ status: schema.lessonVideoRef.status, voiceEnabled: schema.lessonVideoRef.voiceEnabled })
      .from(schema.lessonVideoRef)
      .where(inArray(schema.lessonVideoRef.organizationId, organizationIds));
    const blocks = await db
      .select()
      .from(schema.blockPlacement)
      .where(eq(schema.blockPlacement.lessonId, school.lessonId));

    expect(refs).toEqual([
      { status: 'published', voiceEnabled: true },
      { status: 'published', voiceEnabled: true }
    ]);
    expect(blocks).toEqual([]);
  });
});

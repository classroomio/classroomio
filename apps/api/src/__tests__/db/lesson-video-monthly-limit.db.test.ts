import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({ startGeneration: vi.fn(), startStudioVoice: vi.fn(), createPlayback: vi.fn() }));

vi.mock('@api/services/lesson-video/service-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/services/lesson-video/service-client')>()),
  ...service,
  publishVideo: async () => undefined
}));

import { lessonVideoRouter } from '@api/routes/course/lesson-video';
import { prepareLessonVideo, prepareStudioVoice } from '@api/services/lesson-video/generate';
import { getLessonVideoMonth, holdLessonVideoUse } from '@api/services/lesson-video/monthly-limit';
import { approveLessonVideo, getLessonVideoForLesson } from '@api/services/lesson-video/read';
import { signReceiptPayload } from '@api/services/lesson-video/receipt';
import { Hono } from '@api/utils/hono';
import { createLessonBlock } from '@cio/core/services/block/block';
import { db } from '@cio/db/drizzle';
import { getLessonVideoRefByServiceVideoId } from '@cio/db/queries/lesson-video-ref';
import { insertOrgEntitlementOverride } from '@cio/db/queries/limits';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';
import { ErrorCodes } from '@cio/utils/errors';
import { startOfCurrentMonthUtc } from '@cio/utils/functions';
import { getPlanLimit } from '@cio/utils/plans';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);
const SERVICE_KEY = 'service-key';
const GROWTH_LIMIT = getPlanLimit('lessonVideos', 'GROWTH');
const LIMIT_REACHED = { statusCode: 403, code: ErrorCodes.LESSON_VIDEO_MONTHLY_LIMIT, field: 'lessonVideos' };
const NOT_INCLUDED = { statusCode: 403, code: ErrorCodes.UPGRADE_REQUIRED, field: 'lessonVideos' };

describe.skipIf(!shouldRun)('the monthly limit on new lesson videos (database)', () => {
  const accountId = randomUUID();
  const childId = randomUUID();
  const label = `lesson-video-limit-${accountId.slice(0, 8)}`;
  let userId = '';
  let lessons: Record<string, { courseId: string; lessonId: string }> = {};

  function finishedStream(organizationId: string, lessonId: string, videoId: string) {
    const receipt = {
      v: 1,
      videoId,
      organizationId,
      lessonId,
      generatedAt: new Date().toISOString(),
      llm: { provider: 'example', model: 'example', promptTokens: 100, completionTokens: 0 },
      tts: { provider: null, model: null, characters: 0 }
    };
    const usageReceipt = { receipt, signature: signReceiptPayload(receipt, SERVICE_KEY) };

    return new Response(`event: done\ndata: ${JSON.stringify({ videoId, usageReceipt })}\n\n`);
  }

  beforeAll(async () => {
    vi.stubEnv('LESSON_VIDEO_SERVICE_URL', 'https://video.test');
    vi.stubEnv('LESSON_VIDEO_SERVICE_KEY', SERVICE_KEY);
    vi.stubEnv('LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS', '1500');
    vi.stubEnv('PUBLIC_IS_SELFHOSTED', 'false');

    const email = `${label}@limit.test`;
    const [user] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    userId = user.id;
    await db.insert(schema.profile).values({ id: userId, fullname: label, username: label, email });
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    service.createPlayback.mockResolvedValue({ token: 'token', playerUrl: 'p', expiresAt: 'later', voice: 'browser' });
    service.startGeneration.mockImplementation(async (_config, input) =>
      finishedStream(input.organizationId, input.lessonId, `video-${randomUUID()}`)
    );

    await db.insert(schema.organization).values({ id: accountId, name: label, siteName: label });
    await db
      .insert(schema.organization)
      .values({ id: childId, name: label, siteName: `${label}-child`, parentOrganizationId: accountId });
    lessons = {};

    for (const organizationId of [accountId, childId]) {
      const slug = randomUUID();
      const [group] = await db.insert(schema.group).values({ name: slug, organizationId }).returning();
      const [course] = await db
        .insert(schema.course)
        .values({ title: slug, description: '', groupId: group.id, slug, isPublished: true, status: 'ACTIVE' })
        .returning();
      const [lesson] = await db
        .insert(schema.lesson)
        .values({ courseId: course.id, title: 'Leaves', slug, order: 1 })
        .returning();
      await createLessonBlock(
        lesson.id,
        { type: 'note', data: {}, content: '<p>Leaves are green.</p>', locale: 'en' },
        { actorProfileId: userId }
      );
      lessons[organizationId] = { courseId: course.id, lessonId: lesson.id };
    }
  });

  afterEach(async () => {
    const courseIds = Object.values(lessons).map(({ courseId }) => courseId);
    const organizationIds = [accountId, childId];
    await db.delete(schema.aiTokenUsage).where(inArray(schema.aiTokenUsage.orgId, organizationIds));
    await db.delete(schema.lessonVideoCharge).where(inArray(schema.lessonVideoCharge.organizationId, organizationIds));
    await db.delete(schema.lesson).where(inArray(schema.lesson.courseId, courseIds));
    await db.delete(schema.course).where(inArray(schema.course.id, courseIds));
    await db.delete(schema.groupmember).where(eq(schema.groupmember.profileId, userId));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.profileId, userId));
    await db.delete(schema.group).where(inArray(schema.group.organizationId, organizationIds));
    await db.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, accountId));
    await db.delete(schema.organization).where(eq(schema.organization.id, childId));
    await db.delete(schema.organization).where(eq(schema.organization.id, accountId));
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db.delete(schema.profile).where(eq(schema.profile.id, userId));
    await db.delete(schema.user).where(eq(schema.user.id, userId));
  });

  async function setPlan(planName: 'BASIC' | 'STARTER' | 'GROWTH' | 'SCALE') {
    await db.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, accountId));
    await db.insert(schema.organizationPlan).values({ orgId: accountId, planName, isActive: true });
  }

  /** Videos the account has already made, `startedAt` being now unless another moment is given. */
  async function addMade(howMany: number, startedAt = new Date().toISOString()) {
    const made = { accountOrgId: accountId, organizationId: accountId, startedAt, madeAt: startedAt };
    await db.insert(schema.lessonVideoUse).values(Array.from({ length: howMany }, () => made));
  }

  async function generate(options: { organizationId?: string; force?: boolean; regenerationKey?: string } = {}) {
    const organizationId = options.organizationId ?? accountId;
    const run = await prepareLessonVideo({
      ...lessons[organizationId],
      organizationId,
      userId,
      lessonTitle: 'Leaves',
      courseTitle: 'Biology',
      language: 'en',
      theme: 'chalkboard',
      voice: 'browser',
      force: options.force ?? false,
      regenerationKey: options.force ? (options.regenerationKey ?? randomUUID()) : undefined,
      viewer: 'team'
    });
    if (run.cached) return run.event.data;

    let last: Record<string, unknown> = {};
    for await (const event of run.events) last = event.data;

    return last;
  }

  const used = async (organizationId = accountId) => (await getLessonVideoMonth(organizationId)).used;
  const heldPlaces = async () =>
    (await db.select().from(schema.lessonVideoUse).where(eq(schema.lessonVideoUse.accountOrgId, accountId))).length;

  it('counts a new video and a regenerated one, and not a stored one played again', async () => {
    await setPlan('GROWTH');

    await generate();
    expect(await used()).toBe(1);

    await generate();
    expect(service.startGeneration).toHaveBeenCalledTimes(1);
    expect(await used()).toBe(1);

    await generate({ force: true });
    expect(await used()).toBe(2);
  });

  it('answers a repeat of one regeneration with its video at the limit, without counting it again', async () => {
    await setPlan('GROWTH');
    await addMade(GROWTH_LIMIT - 1);
    const attempt = {
      ...lessons[accountId],
      organizationId: accountId,
      userId,
      lessonTitle: 'Leaves',
      courseTitle: 'Biology',
      language: 'en' as const,
      theme: 'chalkboard',
      voice: 'browser' as const,
      force: true,
      regenerationKey: randomUUID(),
      viewer: 'team' as const
    };
    const first = await prepareLessonVideo(attempt);
    if (!first.cached) for await (const _event of first.events);

    expect(await prepareLessonVideo(attempt)).toMatchObject({ cached: true });
    expect(service.startGeneration).toHaveBeenCalledTimes(1);
    expect(await used()).toBe(GROWTH_LIMIT);
  });

  it('does not count a generation that fails before or after it starts', async () => {
    await setPlan('GROWTH');

    service.startGeneration.mockRejectedValueOnce(new Error('service down'));
    await expect(generate()).rejects.toThrow();

    service.startGeneration.mockResolvedValueOnce(new Response('event: error\ndata: {"message":"failed"}\n\n'));
    await generate().catch(() => undefined);

    service.startGeneration.mockResolvedValueOnce(new Response('event: op\ndata: {"seq":1}\n\n'));
    await generate().catch(() => undefined);

    expect(service.startGeneration).toHaveBeenCalledTimes(3);
    expect(await used()).toBe(0);
    expect(await heldPlaces()).toBe(0);
  });

  it('does not count the studio voice added to a video later, also at the limit', async () => {
    await setPlan('GROWTH');
    await addMade(GROWTH_LIMIT - 1);
    const { videoId } = await generate();
    const ref = await getLessonVideoRefByServiceVideoId({
      organizationId: accountId,
      serviceVideoId: String(videoId)
    });
    service.startStudioVoice.mockResolvedValue(finishedStream(accountId, lessons[accountId].lessonId, String(videoId)));

    const events = await prepareStudioVoice({ ref: ref!, userId });
    service.createPlayback.mockResolvedValue({ token: 'token', playerUrl: 'p', expiresAt: 'later', voice: 'cloud' });
    for await (const _event of events);

    expect(service.startStudioVoice).toHaveBeenCalledTimes(1);

    expect(await used()).toBe(GROWTH_LIMIT);
  });

  it('refuses at the limit before the service is called, and says when there are more', async () => {
    await setPlan('GROWTH');
    await addMade(GROWTH_LIMIT);
    const { resetsAt } = await getLessonVideoMonth(accountId);
    const now = new Date();

    expect(resetsAt).toBe(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString());
    await expect(generate()).rejects.toMatchObject({
      ...LIMIT_REACHED,
      message: expect.stringContaining(resetsAt.slice(0, 10))
    });
    expect(service.startGeneration).not.toHaveBeenCalled();
  });

  it.each(['BASIC', 'STARTER'] as const)('refuses on %s, which has no Video Maker', async (planName) => {
    await setPlan(planName);

    await expect(generate()).rejects.toMatchObject(NOT_INCLUDED);
    expect(service.startGeneration).not.toHaveBeenCalled();
    expect(await getLessonVideoMonth(accountId)).toMatchObject({ used: 0, limit: 0 });
  });

  it('starts again at the first of the month, in UTC', async () => {
    await setPlan('GROWTH');
    const monthStart = startOfCurrentMonthUtc();
    await addMade(GROWTH_LIMIT, new Date(monthStart.getTime() - 1).toISOString());
    expect(await used()).toBe(0);

    await addMade(1, monthStart.toISOString());
    expect(await used()).toBe(1);
  });

  it('shares one count between an organization and its child organizations', async () => {
    await setPlan('GROWTH');
    await addMade(GROWTH_LIMIT - 1);

    await generate({ organizationId: childId });

    expect(await used(accountId)).toBe(GROWTH_LIMIT);
    expect(await used(childId)).toBe(GROWTH_LIMIT);
    await expect(generate()).rejects.toMatchObject(LIMIT_REACHED);
    await expect(generate({ organizationId: childId, force: true })).rejects.toMatchObject(LIMIT_REACHED);
  });

  it('adds active add-ons and overrides to the limit', async () => {
    await setPlan('GROWTH');
    await addMade(GROWTH_LIMIT);
    await db.insert(schema.organizationAddon).values({
      orgId: accountId,
      subscriptionId: label,
      productId: label,
      limitKey: 'lessonVideos',
      amountPerUnit: 5,
      quantity: 2,
      isActive: true,
      payload: {}
    });
    await insertOrgEntitlementOverride({
      orgId: accountId,
      limitKey: 'lessonVideos',
      amount: 3,
      expiresAt: null,
      note: label
    });

    expect(await getLessonVideoMonth(accountId)).toMatchObject({ limit: GROWTH_LIMIT + 13 });
    await generate();
    expect(await used()).toBe(GROWTH_LIMIT + 1);
  });

  it('gives the last place to one of several teachers who ask at the same moment', async () => {
    await setPlan('GROWTH');
    await addMade(GROWTH_LIMIT - 1);
    service.startGeneration.mockImplementation(async (_config, input) => {
      await setTimeout(50);

      return finishedStream(input.organizationId, input.lessonId, `video-${randomUUID()}`);
    });

    const answers = await Promise.allSettled([
      generate({ force: true }),
      generate({ organizationId: childId, force: true }),
      generate({ force: true }),
      generate({ organizationId: childId, force: true })
    ]);
    const refused = answers.filter((answer) => answer.status === 'rejected');

    expect(refused).toHaveLength(3);
    for (const { reason } of refused) expect(reason).toMatchObject(LIMIT_REACHED);
    expect(service.startGeneration).toHaveBeenCalledTimes(1);
    expect(await used()).toBe(GROWTH_LIMIT);
  });

  it('never holds more places than are left, however many ask at once', async () => {
    await setPlan('GROWTH');
    await addMade(GROWTH_LIMIT - 1);

    const answers = await Promise.allSettled(
      Array.from({ length: 12 }, (_, index) => holdLessonVideoUse(index % 2 ? childId : accountId, `request-${index}`))
    );

    expect(answers.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(await heldPlaces()).toBe(GROWTH_LIMIT);
  });

  it('lets a repeat of a running request share its place, and counts their one video once', async () => {
    await setPlan('GROWTH');
    await addMade(GROWTH_LIMIT - 1);
    let finish = () => {};
    const working = new Promise<void>((resolve) => (finish = resolve));
    const { lessonId } = lessons[accountId];
    const videoId = `video-${randomUUID()}`;
    service.startGeneration.mockImplementation(async () => {
      await working;

      return finishedStream(accountId, lessonId, videoId);
    });

    const first = generate();
    await vi.waitFor(() => expect(service.startGeneration).toHaveBeenCalledTimes(1));
    const repeat = generate();
    await vi.waitFor(() => expect(service.startGeneration).toHaveBeenCalledTimes(2));

    expect(await used()).toBe(GROWTH_LIMIT);
    await expect(generate({ force: true })).rejects.toMatchObject(LIMIT_REACHED);

    finish();
    expect(await Promise.all([first, repeat])).toEqual([
      expect.objectContaining({ videoId }),
      expect.objectContaining({ videoId })
    ]);
    expect(await used()).toBe(GROWTH_LIMIT);
    expect(await heldPlaces()).toBe(GROWTH_LIMIT);
  });

  it('still counts the videos of a child organization that was deleted', async () => {
    await setPlan('GROWTH');
    await generate({ organizationId: childId });
    await db.delete(schema.lessonVideoCharge).where(eq(schema.lessonVideoCharge.organizationId, childId));
    await db.delete(schema.aiTokenUsage).where(eq(schema.aiTokenUsage.orgId, childId));
    await db.delete(schema.lesson).where(eq(schema.lesson.courseId, lessons[childId].courseId));
    await db.delete(schema.course).where(eq(schema.course.id, lessons[childId].courseId));
    await db.delete(schema.group).where(eq(schema.group.organizationId, childId));
    await db.delete(schema.organization).where(eq(schema.organization.id, childId));

    expect(await used()).toBe(1);
  });

  it('gives back the place a crash left when the same request makes its video', async () => {
    await setPlan('GROWTH');
    await addMade(GROWTH_LIMIT - 2);
    const regenerationKey = randomUUID();
    const requestKey = `${lessons[accountId].lessonId}:en:${regenerationKey}`;
    const place = { accountOrgId: accountId, organizationId: accountId };
    await db.insert(schema.lessonVideoUse).values([
      { ...place, requestKey },
      { ...place, requestKey: 'another-request' }
    ]);

    await generate({ force: true, regenerationKey });

    const held = await db
      .select({ requestKey: schema.lessonVideoUse.requestKey })
      .from(schema.lessonVideoUse)
      .where(and(eq(schema.lessonVideoUse.accountOrgId, accountId), isNull(schema.lessonVideoUse.madeAt)));
    expect(held).toEqual([{ requestKey: 'another-request' }]);
    expect(await used()).toBe(GROWTH_LIMIT);
  });

  it('counts a place in the month whose limit it was checked against, whatever the database clock says', async () => {
    await setPlan('GROWTH');
    const { resetsAt } = await getLessonVideoMonth(accountId);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(resetsAt) + 50 });

    try {
      await addMade(GROWTH_LIMIT - 1);
      await holdLessonVideoUse(accountId, 'first');

      expect(await used()).toBe(GROWTH_LIMIT);
      await expect(holdLessonVideoUse(accountId, 'second')).rejects.toMatchObject(LIMIT_REACHED);
    } finally {
      vi.useRealTimers();
    }
  });

  describe('when the teacher leaves while the video is made', () => {
    const app = new Hono()
      .use('*', async (c, next) => {
        const context = c as unknown as { set: (key: 'user' | 'session', value: unknown) => void };
        context.set('user', { id: userId });
        context.set('session', { id: 'session' });
        await next();
      })
      .route('/course/:courseId/lesson', lessonVideoRouter);

    /** Leaves after the first event, then lets the service end with `ending`. */
    async function leaveBefore(ending: (videoId: string) => Promise<string>) {
      const { courseId, lessonId } = lessons[accountId];
      const [{ groupId }] = await db
        .select({ groupId: schema.course.groupId })
        .from(schema.course)
        .where(eq(schema.course.id, courseId));
      await db.insert(schema.role).values({ id: ROLE.TUTOR, type: 'TUTOR' }).onConflictDoNothing();
      await db.insert(schema.organizationmember).values({
        organizationId: accountId,
        profileId: userId,
        roleId: ROLE.TUTOR,
        verified: true,
        status: 'ACTIVE'
      });
      await db.insert(schema.groupmember).values({ groupId: groupId!, profileId: userId, roleId: ROLE.TUTOR });
      const videoId = `video-${randomUUID()}`;
      const encoder = new TextEncoder();
      let end = async () => {};
      service.startGeneration.mockImplementation(async (_config, _input, signal: AbortSignal) => {
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            signal.addEventListener('abort', () => controller.error(signal.reason));
            controller.enqueue(encoder.encode('event: op\ndata: {"seq":1}\n\n'));
            end = async () => {
              controller.enqueue(encoder.encode('event: op\ndata: {"seq":2}\n\n'));
              controller.enqueue(encoder.encode(await ending(videoId)));
              controller.close();
            };
          }
        });

        return new Response(body);
      });

      const browser = new AbortController();
      const response = await app.request(`/course/${courseId}/lesson/${lessonId}/explain-video`, {
        method: 'POST',
        body: JSON.stringify({ language: 'en', force: true }),
        headers: { 'content-type': 'application/json' },
        signal: browser.signal
      });
      expect(response.status).toBe(200);
      const reader = response.body!.getReader();
      await reader.read();
      browser.abort();
      await reader.cancel();
      expect(await heldPlaces()).toBe(1);
      await end();

      return videoId;
    }

    const charges = () => db.select().from(schema.aiTokenUsage).where(eq(schema.aiTokenUsage.orgId, accountId));

    it('saves, counts and charges the video once, and shows it when the teacher comes back', async () => {
      await setPlan('GROWTH');
      const { lessonId } = lessons[accountId];
      const videoId = await leaveBefore((id) => finishedStream(accountId, lessonId, id).text());

      await vi.waitFor(async () => expect(await charges()).toHaveLength(1));
      expect(await used()).toBe(1);
      const shown = await getLessonVideoForLesson({
        organizationId: accountId,
        lessonId,
        language: 'en',
        viewer: 'team'
      });
      expect(shown).toMatchObject({ videoId, status: 'draft' });
      expect(await charges()).toHaveLength(1);
    });

    it('costs neither a place nor credits when the video fails', async () => {
      await setPlan('GROWTH');
      await leaveBefore(async () => 'event: error\ndata: {"code":"GENERATION_FAILED","message":"Failed"}\n\n');

      await vi.waitFor(async () => expect(await heldPlaces()).toBe(0));
      expect(await charges()).toHaveLength(0);
    });
  });

  it('frees a place whose request died, after a while', async () => {
    await setPlan('GROWTH');
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
    const place = { accountOrgId: accountId, organizationId: accountId };
    const monthStart = startOfCurrentMonthUtc().toISOString();
    const recent = [minutesAgo(1), minutesAgo(31)].map((startedAt) =>
      startedAt < monthStart ? monthStart : startedAt
    );
    await db.insert(schema.lessonVideoUse).values(recent.map((startedAt) => ({ ...place, startedAt })));

    expect(await used()).toBe(recent.filter((startedAt) => startedAt > minutesAgo(30)).length);
  });

  it('still plays and publishes a stored video after a downgrade', async () => {
    await setPlan('GROWTH');
    const { videoId } = await generate();
    await setPlan('BASIC');
    const video = {
      organizationId: accountId,
      lessonId: lessons[accountId].lessonId,
      language: 'en' as const,
      videoId: String(videoId),
      viewer: 'team' as const
    };

    expect(await approveLessonVideo(video)).toMatchObject({ videoId, status: 'published' });
    expect(await getLessonVideoForLesson({ ...video, viewer: 'student' })).toMatchObject({ videoId });
    expect(await generate()).toMatchObject({ videoId, cached: true });
    await expect(generate({ force: true })).rejects.toMatchObject(NOT_INCLUDED);
  });
});

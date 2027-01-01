import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({
  startGeneration: vi.fn(),
  startStudioVoice: vi.fn(),
  getNarrationLength: vi.fn(),
  createPlayback: vi.fn()
}));

vi.mock('@api/services/lesson-video/service-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/services/lesson-video/service-client')>()),
  ...service,
  publishVideo: async () => undefined,
  unpublishVideo: async () => undefined
}));

import { failSavingVideosOf } from './lesson-video-save-failure';
import { lessonVideoRouter } from '@api/routes/course/lesson-video';
import { LESSON_VIDEO_GENERATION_TIMEOUT_MS } from '@api/services/lesson-video/config';
import { prepareLessonVideo, prepareStudioVoice } from '@api/services/lesson-video/generate';
import {
  getLanguagesBeingMade,
  getLessonVideoMonth,
  holdLessonVideoUse,
  type HeldLessonVideoUse
} from '@api/services/lesson-video/monthly-limit';
import {
  approveLessonVideo,
  getLessonVideoForLesson,
  getLessonVideoWithProgress,
  unapproveLessonVideo
} from '@api/services/lesson-video/read';
import { signReceiptPayload } from '@api/services/lesson-video/receipt';
import { Hono } from '@api/utils/hono';
import { createLessonBlock } from '@cio/core/services/block/block';
import { env } from '@cio/core/config/env';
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
const VIDEO_LIMIT = 25;
const LIMIT_REACHED = { statusCode: 403, code: ErrorCodes.LESSON_VIDEO_MONTHLY_LIMIT, field: 'lessonVideos' };
const NOT_INCLUDED = { statusCode: 403, code: ErrorCodes.UPGRADE_REQUIRED, field: 'lessonVideos' };

describe.skipIf(!shouldRun)('the monthly limit on new lesson videos (database)', () => {
  const accountId = randomUUID();
  const childId = randomUUID();
  const label = `lesson-video-limit-${accountId.slice(0, 8)}`;
  let userId = '';
  let places: HeldLessonVideoUse[] = [];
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

    const email = `${label}@limit.test`;
    const [user] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    userId = user.id;
    await db.insert(schema.profile).values({ id: userId, fullname: label, username: label, email });
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    env.PUBLIC_IS_SELFHOSTED = 'false';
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
    for (const place of places) await place.settle();
    places = [];
    const courseIds = Object.values(lessons).map(({ courseId }) => courseId);
    const organizationIds = [accountId, childId];
    await db.delete(schema.aiTokenUsage).where(inArray(schema.aiTokenUsage.orgId, organizationIds));
    await db.delete(schema.lessonVideoCharge).where(inArray(schema.lessonVideoCharge.organizationId, organizationIds));
    await db.delete(schema.lessonVideoUse).where(inArray(schema.lessonVideoUse.organizationId, organizationIds));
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

  /** Puts the account on a plan, with nothing but what the plan itself includes. */
  async function setPlan(planName: 'BASIC' | 'STARTER' | 'EARLY_ADOPTER' | 'GROWTH' | 'SCALE' | 'ENTERPRISE') {
    await db.delete(schema.orgEntitlementOverride).where(eq(schema.orgEntitlementOverride.orgId, accountId));
    await db.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, accountId));
    await db.insert(schema.organizationPlan).values({ orgId: accountId, planName, isActive: true });
  }

  /** Gives the account a number of videos a month, on a plan that has none of its own. */
  async function giveVideos() {
    await setPlan('STARTER');
    await insertOrgEntitlementOverride({
      orgId: accountId,
      limitKey: 'lessonVideos',
      amount: VIDEO_LIMIT,
      expiresAt: null,
      note: label
    });
  }

  /** Videos the account has already made, `startedAt` being now unless another moment is given. */
  async function addMade(howMany: number, startedAt = new Date().toISOString()) {
    const { lessonId } = lessons[accountId];
    const owner = { accountOrgId: accountId, organizationId: accountId, userId, lessonId, language: 'en' };
    const made = { ...owner, startedAt, madeAt: startedAt };
    await db.insert(schema.lessonVideoUse).values(Array.from({ length: howMany }, () => made));
  }

  /** Another lesson with text in the course of an organization. */
  async function addLesson(organizationId: string) {
    const { courseId } = lessons[organizationId];
    const slug = randomUUID();
    const [lesson] = await db.insert(schema.lesson).values({ courseId, title: 'Leaves', slug, order: 2 }).returning();
    await createLessonBlock(
      lesson.id,
      { type: 'note', data: {}, content: '<p>Leaves are green.</p>', locale: 'en' },
      { actorProfileId: userId }
    );

    return lesson.id;
  }

  async function generate(
    options: {
      organizationId?: string;
      lessonId?: string;
      language?: 'en' | 'da';
      theme?: string;
      force?: boolean;
    } = {}
  ) {
    const organizationId = options.organizationId ?? accountId;
    const run = await prepareLessonVideo({
      ...lessons[organizationId],
      ...(options.lessonId ? { lessonId: options.lessonId } : {}),
      organizationId,
      userId,
      lessonTitle: 'Leaves',
      courseTitle: 'Biology',
      language: options.language ?? 'en',
      theme: options.theme ?? 'chalkboard',
      voice: 'browser',
      force: options.force ?? false,
      regenerationKey: options.force ? randomUUID() : undefined,
      viewer: 'team'
    });
    if (run.cached) return run.event.data;

    let last: Record<string, unknown> = {};
    for await (const event of run.events) last = event.data;

    return last;
  }

  /** Holds a place for a video of a lesson nobody else asks for. */
  async function hold(organizationId = accountId) {
    const video = { lessonId: randomUUID(), language: 'en', textLength: 300, voice: 'browser' as const };
    const place = await holdLessonVideoUse({ organizationId, userId, ...video });
    places.push(place);

    return place;
  }

  const used = async (organizationId = accountId) => (await getLessonVideoMonth(organizationId, userId)).used;
  const heldPlaces = async () =>
    (await db.select().from(schema.lessonVideoUse).where(eq(schema.lessonVideoUse.accountOrgId, accountId))).length;

  it('counts a new video and a regenerated one, and not a stored one played again', async () => {
    await giveVideos();

    await generate();
    expect(await used()).toBe(1);

    await generate();
    expect(service.startGeneration).toHaveBeenCalledTimes(1);
    expect(await used()).toBe(1);

    await generate({ force: true });
    expect(await used()).toBe(2);
  });

  it('answers a repeat of one regeneration with its video at the limit, without counting it again', async () => {
    await giveVideos();
    await addMade(VIDEO_LIMIT - 1);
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
    expect(await used()).toBe(VIDEO_LIMIT);
  });

  it('does not count a generation that fails before or after it starts', async () => {
    await giveVideos();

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

  it('charges nothing for a video that could not be saved, and once for the next one', async () => {
    await giveVideos();
    const charges = () =>
      db.select().from(schema.lessonVideoCharge).where(eq(schema.lessonVideoCharge.organizationId, accountId));
    const repair = await failSavingVideosOf(accountId);

    try {
      await expect(generate({ force: true })).rejects.toThrow();
      expect(service.startGeneration).toHaveBeenCalledTimes(1);
      expect(await charges()).toEqual([]);
      expect(await heldPlaces()).toBe(0);
    } finally {
      await repair();
    }

    const { videoId } = await generate({ force: true });
    expect(await charges()).toMatchObject([{ serviceVideoId: videoId, chargedAt: expect.any(String) }]);
    expect(await used()).toBe(1);
  });

  it('does not count the studio voice added to a video later, also at the limit', async () => {
    await giveVideos();
    await addMade(VIDEO_LIMIT - 1);
    const { videoId } = await generate();
    const ref = await getLessonVideoRefByServiceVideoId({
      organizationId: accountId,
      serviceVideoId: String(videoId)
    });
    service.getNarrationLength.mockResolvedValue(300);
    service.startStudioVoice.mockResolvedValue(finishedStream(accountId, lessons[accountId].lessonId, String(videoId)));

    const events = await prepareStudioVoice({ ref: ref!, userId });
    service.createPlayback.mockResolvedValue({ token: 'token', playerUrl: 'p', expiresAt: 'later', voice: 'cloud' });
    for await (const _event of events);

    expect(service.startStudioVoice).toHaveBeenCalledTimes(1);

    expect(await used()).toBe(VIDEO_LIMIT);
  });

  it('refuses at the limit before the service is called, and says when there are more', async () => {
    await giveVideos();
    await addMade(VIDEO_LIMIT);
    const { resetsAt } = await getLessonVideoMonth(accountId, userId);
    const now = new Date();

    expect(resetsAt).toBe(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString());
    await expect(generate()).rejects.toMatchObject({
      ...LIMIT_REACHED,
      message: expect.stringContaining(resetsAt.slice(0, 10))
    });
    expect(service.startGeneration).not.toHaveBeenCalled();
  });

  it.each(['GROWTH', 'SCALE', 'ENTERPRISE'] as const)('has no monthly number on %s', async (planName) => {
    await setPlan(planName);
    await addMade(1_000);

    await generate();
    await generate({ force: true });

    expect(await getLessonVideoMonth(accountId, userId)).toMatchObject({ used: 1_002, limit: null });
  });

  it('is limited by AI credits alone on a plan without a number', async () => {
    await setPlan('GROWTH');
    const spent = { orgId: accountId, userId, courseId: lessons[accountId].courseId, model: 'spent' };
    const costUnits = getPlanLimit('aiTokens', 'GROWTH');
    await db.insert(schema.aiTokenUsage).values({ ...spent, promptTokens: 0, completionTokens: 0, costUnits });

    await expect(generate()).rejects.toMatchObject({ statusCode: 402, code: 'TOKEN_LIMIT_REACHED' });
    expect(service.startGeneration).not.toHaveBeenCalled();
    expect(await heldPlaces()).toBe(0);
  });

  it('starts again at the first of the month, in UTC', async () => {
    await giveVideos();
    const monthStart = startOfCurrentMonthUtc();
    await addMade(VIDEO_LIMIT, new Date(monthStart.getTime() - 1).toISOString());
    expect(await used()).toBe(0);

    await addMade(1, monthStart.toISOString());
    expect(await used()).toBe(1);
  });

  it('shares one count between an organization and its child organizations', async () => {
    await giveVideos();
    await addMade(VIDEO_LIMIT - 1);

    await generate({ organizationId: childId });

    expect(await used(accountId)).toBe(VIDEO_LIMIT);
    expect(await used(childId)).toBe(VIDEO_LIMIT);
    await expect(generate()).rejects.toMatchObject(LIMIT_REACHED);
    await expect(generate({ organizationId: childId, force: true })).rejects.toMatchObject(LIMIT_REACHED);
  });

  it('adds active add-ons and overrides to the limit', async () => {
    await giveVideos();
    await addMade(VIDEO_LIMIT);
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

    expect(await getLessonVideoMonth(accountId, userId)).toMatchObject({ limit: VIDEO_LIMIT + 13 });
    await generate();
    expect(await used()).toBe(VIDEO_LIMIT + 1);
  });

  it('gives the last place to one of several teachers who ask at the same moment', async () => {
    await giveVideos();
    await addMade(VIDEO_LIMIT - 1);
    service.startGeneration.mockImplementation(async (_config, input) => {
      await setTimeout(50);

      return finishedStream(input.organizationId, input.lessonId, `video-${randomUUID()}`);
    });

    const otherLessonId = await addLesson(accountId);
    const otherChildLessonId = await addLesson(childId);
    const answers = await Promise.allSettled([
      generate({ force: true }),
      generate({ organizationId: childId, force: true }),
      generate({ lessonId: otherLessonId, force: true }),
      generate({ organizationId: childId, lessonId: otherChildLessonId, force: true })
    ]);
    const refused = answers.filter((answer) => answer.status === 'rejected');

    expect(refused).toHaveLength(3);
    for (const { reason } of refused) expect(reason).toMatchObject(LIMIT_REACHED);
    expect(service.startGeneration).toHaveBeenCalledTimes(1);
    expect(await used()).toBe(VIDEO_LIMIT);
  });

  it('never holds more places than are left, however many ask at once', async () => {
    await giveVideos();
    await addMade(VIDEO_LIMIT - 1);

    const answers = await Promise.allSettled(
      Array.from({ length: 12 }, (_, index) => hold(index % 2 ? childId : accountId))
    );

    expect(answers.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(await heldPlaces()).toBe(VIDEO_LIMIT);
  });

  describe('while the video of a lesson is being made', () => {
    const IN_PROGRESS = { statusCode: 409, code: ErrorCodes.LESSON_VIDEO_IN_PROGRESS };
    const making = () => getLanguagesBeingMade({ organizationId: accountId, lessonId: lessons[accountId].lessonId });

    /** Starts a generation that ends when the returned function is called. */
    async function startMaking(options: Parameters<typeof generate>[0] = {}) {
      let end = (_outcome: 'made' | 'failed') => {};
      const outcome = new Promise<'made' | 'failed'>((resolve) => (end = resolve));
      service.startGeneration.mockImplementationOnce(async (_config, input) =>
        (await outcome) === 'made'
          ? finishedStream(input.organizationId, input.lessonId, `video-${randomUUID()}`)
          : new Response('event: error\ndata: {"code":"GENERATION_FAILED","message":"Failed"}\n\n')
      );
      const calls = service.startGeneration.mock.calls.length;
      const generation = generate(options);
      await vi.waitFor(() => expect(service.startGeneration).toHaveBeenCalledTimes(calls + 1));

      return async (how: 'made' | 'failed') => {
        end(how);
        await generation.catch(() => undefined);
      };
    }

    it('refuses every other generation of it, before a place, a charge or a call to the service', async () => {
      await giveVideos();
      await addMade(VIDEO_LIMIT - 1);
      const end = await startMaking();

      for (const options of [{}, { theme: 'paper' }, { force: true }, { force: true, theme: 'paper' }]) {
        await expect(generate(options)).rejects.toMatchObject(IN_PROGRESS);
      }
      expect(service.startGeneration).toHaveBeenCalledTimes(1);
      expect(await used()).toBe(VIDEO_LIMIT);
      expect(await making()).toEqual(['en']);

      await end('made');

      expect(await making()).toEqual([]);
      expect(await used()).toBe(VIDEO_LIMIT);
      expect(await db.select().from(schema.aiTokenUsage).where(eq(schema.aiTokenUsage.orgId, accountId))).toHaveLength(
        1
      );
    });

    it('starts one of several requests that arrive at the same moment', async () => {
      await giveVideos();
      service.startGeneration.mockImplementation(async (_config, input) => {
        await setTimeout(100);

        return finishedStream(input.organizationId, input.lessonId, `video-${randomUUID()}`);
      });
      const answers = await Promise.allSettled(Array.from({ length: 8 }, () => generate({ force: true })));
      const refused = answers.filter((answer) => answer.status === 'rejected');

      expect(refused).toHaveLength(7);
      for (const { reason } of refused) expect(reason).toMatchObject(IN_PROGRESS);
      expect(service.startGeneration).toHaveBeenCalledTimes(1);
      expect(await used()).toBe(1);
    });

    it('plays the video that was finished just before the request took its place', async () => {
      await giveVideos();
      const end = await startMaking();
      let release = () => {};
      let isWaiting = false;
      const locked = new Promise<void>((resolve) => (release = resolve));
      const lock = db.transaction(async (tx) => {
        await tx.select().from(schema.organization).where(eq(schema.organization.id, accountId)).for('no key update');
        isWaiting = true;
        await locked;
      });
      await vi.waitFor(() => expect(isWaiting).toBe(true));

      const late = generate();
      await setTimeout(300);
      await end('made');
      release();
      await lock;

      expect(await late).toMatchObject({ cached: true });
      expect(service.startGeneration).toHaveBeenCalledTimes(1);
      expect(await used()).toBe(1);
      expect(await heldPlaces()).toBe(1);
    });

    it('does not hold up another lesson or another language', async () => {
      await giveVideos();
      const end = await startMaking();

      await generate({ language: 'da' });
      await generate({ lessonId: await addLesson(accountId) });
      expect(await making()).toEqual(['en']);

      await end('made');
      expect(await used()).toBe(3);
    });

    it('allows another try as soon as it failed', async () => {
      await giveVideos();
      const end = await startMaking();
      await end('failed');

      expect(await making()).toEqual([]);
      await generate();
      expect(await used()).toBe(1);
    });

    it('gives up on one that takes too long, however busy its stream is, and frees the lesson at once', async () => {
      await giveVideos();
      const timers = vi.spyOn(globalThis, 'setTimeout');
      let sending: ReturnType<typeof setInterval> | undefined;
      service.startGeneration.mockImplementationOnce(async (_config, _input, signal: AbortSignal) => {
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            sending = setInterval(() => controller.enqueue(new TextEncoder().encode('event: op\ndata: {}\n\n')), 5);
            signal.addEventListener('abort', () => {
              clearInterval(sending);
              controller.error(signal.reason);
            });
          }
        });

        return new Response(body);
      });

      try {
        const failed = generate().catch((error) => error);
        await vi.waitFor(() => expect(sending).toBeDefined());
        await setTimeout(50);
        expect(await making()).toEqual(['en']);

        const deadline = timers.mock.calls.find(([, delay]) => delay === LESSON_VIDEO_GENERATION_TIMEOUT_MS);
        deadline![0]();

        expect(await failed).toMatchObject({ statusCode: 504, code: ErrorCodes.LESSON_VIDEO_GENERATION_FAILED });
      } finally {
        clearInterval(sending);
        timers.mockRestore();
      }

      expect(await making()).toEqual([]);
      expect(await used()).toBe(0);
      expect(
        await db.select().from(schema.lessonVideoCharge).where(eq(schema.lessonVideoCharge.organizationId, accountId))
      ).toEqual([]);
      await generate();
      expect(await used()).toBe(1);
    });

    it('never shows the new video as one that is still being made', async () => {
      await giveVideos();
      const { videoId: oldId } = await generate();
      const lesson = { organizationId: accountId, lessonId: lessons[accountId].lessonId };
      const read = () => getLessonVideoWithProgress({ ...lesson, language: 'en', viewer: 'team' });
      const end = await startMaking({ force: true });
      expect(await read()).toMatchObject({ video: { videoId: oldId }, languagesBeingMade: ['en'] });

      const playback = { token: 'token', playerUrl: 'p', expiresAt: 'later', voice: 'browser' };
      service.createPlayback.mockImplementationOnce(async () => {
        await end('made');

        return playback;
      });
      const after = await read();

      expect(after).toMatchObject({ video: { videoId: expect.any(String) }, languagesBeingMade: [] });
      expect(after).not.toMatchObject({ video: { videoId: oldId } });
    });

    it('refuses a second one on a self-hosted instance too, which has no monthly limit', async () => {
      env.PUBLIC_IS_SELFHOSTED = 'true';
      const end = await startMaking();

      await expect(generate({ force: true })).rejects.toMatchObject(IN_PROGRESS);
      await end('made');
      await generate({ force: true });
      expect(service.startGeneration).toHaveBeenCalledTimes(2);
    });

    it('keeps a long run its place, and frees the lesson minutes after a crash', async () => {
      await giveVideos();
      const { lessonId } = lessons[accountId];
      const place = { organizationId: accountId, userId, lessonId, language: 'en' };
      const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
      const startedAt = new Date(Math.max(Date.parse(ago(20)), startOfCurrentMonthUtc().getTime())).toISOString();
      await db.insert(schema.lessonVideoUse).values({ ...place, accountOrgId: accountId, startedAt, seenAt: ago(1) });
      await expect(generate({ force: true })).rejects.toMatchObject(IN_PROGRESS);

      await db
        .update(schema.lessonVideoUse)
        .set({ seenAt: ago(3) })
        .where(eq(schema.lessonVideoUse.lessonId, lessonId));
      expect(await making()).toEqual([]);
      expect(await used()).toBe(0);

      await generate({ force: true });
      expect(await used()).toBe(1);
      expect(await heldPlaces()).toBe(1);
    });

    it('renews the place of a request that is still running, and stops when it ends', async () => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });

      try {
        await giveVideos();
        const { lessonId } = lessons[accountId];
        const video = { lessonId, language: 'en', textLength: 300, voice: 'browser' as const };
        const place = await holdLessonVideoUse({ organizationId: accountId, userId, ...video });
        const seenAt = async () => {
          const [row] = await db
            .select({ seenAt: schema.lessonVideoUse.seenAt })
            .from(schema.lessonVideoUse)
            .where(eq(schema.lessonVideoUse.id, place.useId));

          return Date.parse(row.seenAt);
        };
        const first = await seenAt();
        vi.advanceTimersByTime(60_000);
        await vi.waitFor(async () => expect(await seenAt()).toBeGreaterThan(first));

        await place.settle();
        expect(vi.getTimerCount()).toBe(0);
        expect(await heldPlaces()).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('still counts the videos of a child organization that was deleted', async () => {
    await giveVideos();
    await generate({ organizationId: childId });
    await db.delete(schema.lessonVideoCharge).where(eq(schema.lessonVideoCharge.organizationId, childId));
    await db.delete(schema.aiTokenUsage).where(eq(schema.aiTokenUsage.orgId, childId));
    await db.delete(schema.lesson).where(eq(schema.lesson.courseId, lessons[childId].courseId));
    await db.delete(schema.course).where(eq(schema.course.id, lessons[childId].courseId));
    await db.delete(schema.group).where(eq(schema.group.organizationId, childId));
    await db.delete(schema.organization).where(eq(schema.organization.id, childId));

    expect(await used()).toBe(1);
  });

  it('counts a place in the month whose limit it was checked against, whatever the database clock says', async () => {
    await giveVideos();
    const { resetsAt } = await getLessonVideoMonth(accountId, userId);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(resetsAt) + 50 });

    try {
      await addMade(VIDEO_LIMIT - 1);
      await hold();

      expect(await used()).toBe(VIDEO_LIMIT);
      await expect(hold()).rejects.toMatchObject(LIMIT_REACHED);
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
      await giveVideos();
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
      await giveVideos();
      await leaveBefore(async () => 'event: error\ndata: {"code":"GENERATION_FAILED","message":"Failed"}\n\n');

      await vi.waitFor(async () => expect(await heldPlaces()).toBe(0));
      expect(await charges()).toHaveLength(0);
    });
  });

  it('still plays, publishes and unpublishes a stored video after a downgrade', async () => {
    await setPlan('GROWTH');
    await generate({ force: true });
    const { videoId } = await generate({ force: true });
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
    expect(await unapproveLessonVideo(video)).toMatchObject({ videoId, status: 'draft' });
    expect(await generate()).toMatchObject({ videoId, cached: true });
    await expect(generate({ force: true })).rejects.toMatchObject(NOT_INCLUDED);
  });
});

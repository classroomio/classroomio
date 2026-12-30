import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({
  startGeneration: vi.fn(),
  startStudioVoice: vi.fn(),
  getNarrationLength: vi.fn(),
  createPlayback: vi.fn(),
  supportsVideoLimits: vi.fn()
}));

vi.mock('@api/services/lesson-video/service-client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@api/services/lesson-video/service-client')>();

  return { ...original, ...service };
});

import { prepareLessonVideo, prepareStudioVoice, type LessonVideoRun } from '@api/services/lesson-video/generate';
import { getLessonVideoMonth } from '@api/services/lesson-video/monthly-limit';
import { signReceiptPayload } from '@api/services/lesson-video/receipt';
import { env } from '@cio/core/config/env';
import { db } from '@cio/db/drizzle';
import { waitForEarlierCharges } from '@cio/db/queries/agent';
import { saveLessonVideoRef } from '@cio/db/queries/lesson-video-ref';
import * as schema from '@cio/db/schema';
import { ErrorCodes } from '@cio/utils/errors';
import { getPlanLimit } from '@cio/utils/plans';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);
const SERVICE_KEY = 'service-key';
const NO_CREDITS = { statusCode: 402, code: 'TOKEN_LIMIT_REACHED' };
/** What a video read by the browser is expected to cost. */
const ONE_VIDEO = 10_000;

describe.skipIf(!shouldRun)('starting videos (database)', () => {
  const accountId = randomUUID();
  const childId = randomUUID();
  const organizationIds = [accountId, childId];
  const label = `lesson-video-credits-${accountId.slice(0, 8)}`;
  const use = schema.lessonVideoUse;
  let teacher = '';
  let colleague = '';

  async function addPerson(name: string) {
    const email = `${name}-${label}@credits.test`;
    const [user] = await db.insert(schema.user).values({ name, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: user.id, fullname: name, username: `${name}-${label}`, email });

    return user.id;
  }

  beforeAll(async () => {
    vi.stubEnv('LESSON_VIDEO_SERVICE_URL', 'https://video.test');
    vi.stubEnv('LESSON_VIDEO_SERVICE_KEY', SERVICE_KEY);
    vi.stubEnv('LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS', '10000');
    teacher = await addPerson('teacher');
    colleague = await addPerson('colleague');
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    env.PUBLIC_IS_SELFHOSTED = 'false';
    service.supportsVideoLimits.mockResolvedValue(true);
    service.createPlayback.mockResolvedValue({ token: 'token', playerUrl: 'p', expiresAt: 'later', voice: 'browser' });
    service.startGeneration.mockImplementation(async (_config, { organizationId, lessonId }) => {
      const videoId = `video-${randomUUID()}`;
      const receipt = {
        v: 1,
        videoId,
        organizationId,
        lessonId,
        generatedAt: new Date().toISOString(),
        llm: { provider: 'example', model: 'example', promptTokens: 6_000, completionTokens: 1_000 },
        tts: { provider: null, model: null, characters: 0 }
      };
      const usageReceipt = { receipt, signature: signReceiptPayload(receipt, SERVICE_KEY) };

      return new Response(`event: done\ndata: ${JSON.stringify({ videoId, usageReceipt })}\n\n`);
    });

    await db.insert(schema.organization).values({ id: accountId, name: label, siteName: label });
    await db
      .insert(schema.organization)
      .values({ id: childId, name: label, siteName: `${label}-child`, parentOrganizationId: accountId });
  });

  afterEach(async () => {
    await db.delete(schema.aiTokenUsage).where(inArray(schema.aiTokenUsage.orgId, organizationIds));
    await db.delete(schema.lessonVideoCharge).where(inArray(schema.lessonVideoCharge.organizationId, organizationIds));
    await db.delete(schema.asset).where(inArray(schema.asset.organizationId, organizationIds));
    await db.delete(schema.organizationPlan).where(inArray(schema.organizationPlan.orgId, organizationIds));
    await db.delete(schema.organization).where(eq(schema.organization.id, childId));
    await db.delete(schema.organization).where(eq(schema.organization.id, accountId));
    await db.delete(use).where(inArray(use.organizationId, organizationIds));
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db.delete(schema.profile).where(inArray(schema.profile.id, [teacher, colleague]));
    await db.delete(schema.user).where(inArray(schema.user.id, [teacher, colleague]));
  });

  /** Puts the account on Growth with this many credits left. */
  async function leaveCredits(units: number) {
    await db.insert(schema.organizationPlan).values({ orgId: accountId, planName: 'GROWTH', isActive: true });
    await db.insert(schema.aiTokenUsage).values({
      orgId: accountId,
      userId: teacher,
      courseId: randomUUID(),
      promptTokens: 0,
      completionTokens: 0,
      costUnits: getPlanLimit('aiTokens', 'GROWTH') - units,
      model: 'spent-before'
    });
  }

  async function addEntry(organizationId: string = accountId) {
    const entry = { organizationId, kind: 'video' as const, provider: 'video_maker', storageProvider: 'video_maker' };
    const [asset] = await db
      .insert(schema.asset)
      .values({ ...entry, isExternal: true, title: 'Leaves' })
      .returning();

    return asset.id;
  }

  interface Wanted {
    organizationId?: string;
    userId?: string;
    assetId?: string;
    text?: string;
    voice?: 'cloud' | 'browser';
    language?: 'en' | 'fr';
    regenerationKey?: string;
  }

  /** Starts a video and leaves it being made until `finish` reads it to its end. */
  async function start(wanted: Wanted = {}): Promise<LessonVideoRun> {
    const { organizationId = accountId, userId = teacher, voice = 'browser', language = 'en' } = wanted;
    const { text = 'Leaves are green.', regenerationKey } = wanted;
    const lessonId = wanted.assetId ?? (await addEntry(organizationId));

    return prepareLessonVideo({
      organizationId,
      userId,
      courseId: null,
      lessonId,
      lessonTitle: 'Leaves',
      courseTitle: '',
      ownText: text,
      language,
      theme: 'chalkboard',
      voice,
      force: regenerationKey !== undefined,
      regenerationKey,
      viewer: 'team'
    });
  }

  async function finish(run: LessonVideoRun): Promise<Record<string, unknown>> {
    if (run.cached) return run.event.data;

    let last: Record<string, unknown> = {};
    for await (const event of run.events) last = event.data;

    return last;
  }

  async function startAtOnce(howMany: number, wanted: Wanted = {}) {
    const starting = Array.from({ length: howMany }, () => start(wanted));
    const results = await Promise.allSettled(starting);
    const runs = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
    const refusals = results.flatMap((result) => (result.status === 'rejected' ? [result.reason] : []));

    return { runs, refusals };
  }

  describe('with the credits they need', () => {
    it('starts no video when many are asked for with credits for less than one', async () => {
      await leaveCredits(ONE_VIDEO - 1);
      const { runs, refusals } = await startAtOnce(40);

      expect(runs).toHaveLength(0);
      for (const refusal of refusals) expect(refusal).toMatchObject(NO_CREDITS);
      expect(service.startGeneration).not.toHaveBeenCalled();
    });

    it('starts as many at once as the credits cover, in the account and its child organizations together', async () => {
      await leaveCredits(3 * ONE_VIDEO);
      const [ofAccount, ofChild] = await Promise.all([
        startAtOnce(10),
        startAtOnce(10, { organizationId: childId, userId: colleague })
      ]);
      const runs = [...ofAccount.runs, ...ofChild.runs];

      expect(runs).toHaveLength(3);
      for (const refusal of [...ofAccount.refusals, ...ofChild.refusals]) expect(refusal).toMatchObject(NO_CREDITS);

      for (const run of runs) await finish(run);
      await expect(start()).rejects.toMatchObject(NO_CREDITS);
      expect(await db.select().from(use).where(inArray(use.organizationId, organizationIds))).toHaveLength(3);
    });

    it('holds nothing for a video that failed', async () => {
      await leaveCredits(ONE_VIDEO);
      service.startGeneration.mockResolvedValueOnce(new Response('event: op\ndata: {"seq":1}\n\n'));
      const failing = await start();
      await expect(start()).rejects.toMatchObject(NO_CREDITS);
      await expect(finish(failing)).rejects.toMatchObject({ code: ErrorCodes.LESSON_VIDEO_GENERATION_FAILED });

      await finish(await start());
    });

    it('needs more for the studio voice and for a longer text, up to a limit', async () => {
      const long = { voice: 'cloud' as const, text: 'Leaves. '.repeat(1_000) };
      await leaveCredits(ONE_VIDEO + 20_000);

      const { runs } = await startAtOnce(2, long);
      expect(runs).toHaveLength(1);
      await expect(start()).rejects.toMatchObject(NO_CREDITS);
    });

    it('asks for no more than a free video can say', async () => {
      const spent = getPlanLimit('aiTokens', 'BASIC') - ONE_VIDEO - 8_000;
      const usage = { orgId: accountId, userId: teacher, courseId: randomUUID(), promptTokens: 0, completionTokens: 0 };
      await db.insert(schema.aiTokenUsage).values({ ...usage, costUnits: spent, model: 'spent-before' });

      await finish(await start({ voice: 'cloud', text: 'Leaves. '.repeat(300) }));
    });

    async function oweVideoOfChild() {
      const generatedAt = new Date().toISOString();
      const used = { promptTokens: 1_000, completionTokens: 0, voiceCharacters: 900 };
      const [owed] = await db
        .insert(schema.lessonVideoCharge)
        .values({
          organizationId: childId,
          lessonId: randomUUID(),
          userId: teacher,
          serviceVideoId: 'owed',
          generatedAt,
          ...used
        })
        .returning();

      return owed.id;
    }

    it('counts a finished video that is not charged yet, of any organization of the account', async () => {
      await leaveCredits(2 * ONE_VIDEO);
      await oweVideoOfChild();

      const { runs } = await startAtOnce(2);
      expect(runs).toHaveLength(1);
    });

    it('waits for a charge that is being written, and counts it once', async () => {
      await leaveCredits(2 * ONE_VIDEO);
      const owedId = await oweVideoOfChild();
      let starting: Promise<LessonVideoRun> | undefined;

      await db.transaction(async (tx) => {
        await waitForEarlierCharges(tx, accountId);
        await tx
          .update(schema.lessonVideoCharge)
          .set({ chargedAt: new Date().toISOString(), chargedVoiceCharacters: 900 })
          .where(eq(schema.lessonVideoCharge.id, owedId));
        await tx.insert(schema.aiTokenUsage).values({
          orgId: childId,
          userId: teacher,
          courseId: randomUUID(),
          promptTokens: 0,
          completionTokens: 0,
          costUnits: ONE_VIDEO,
          model: 'being-charged'
        });

        starting = start();
        await new Promise((resolve) => setTimeout(resolve, 500));
        expect(service.startGeneration).not.toHaveBeenCalled();
      });

      await finish(await starting!);
      expect(service.startGeneration).toHaveBeenCalledTimes(1);
    });
  });

  it('starts a video while a charge of the same account is still being written', async () => {
    await leaveCredits(5 * ONE_VIDEO);
    let starting: Promise<LessonVideoRun> | undefined;

    await db.transaction(async (tx) => {
      await waitForEarlierCharges(tx, accountId);
      starting = start({ organizationId: childId });
      await new Promise((resolve) => setTimeout(resolve, 500));

      await tx.insert(schema.aiTokenUsage).values({
        orgId: accountId,
        userId: teacher,
        courseId: randomUUID(),
        promptTokens: 0,
        completionTokens: 0,
        costUnits: ONE_VIDEO,
        model: 'being-charged'
      });
    });

    await finish(await starting!);
    expect(service.startGeneration).toHaveBeenCalledTimes(1);
  });

  it('tells before a video is asked for whether the account has credits', async () => {
    expect(await getLessonVideoMonth(accountId, teacher)).toMatchObject({ hasCredits: true });

    await leaveCredits(0);
    expect(await getLessonVideoMonth(childId, colleague)).toMatchObject({ hasCredits: false });
  });

  describe('when the studio voice is added later', () => {
    const NARRATION = 2_000;
    /** What the voice of such a narration costs. */
    const ONE_VOICE = 20_000;
    const voiced = new Set<string>();

    beforeEach(() => {
      voiced.clear();
      service.getNarrationLength.mockResolvedValue(NARRATION);
      service.createPlayback.mockImplementation(async (_config, { videoId }) => {
        const voice = voiced.has(videoId) ? 'cloud' : 'browser';

        return { token: 'token', playerUrl: 'p', expiresAt: 'later', voice };
      });
      service.startStudioVoice.mockImplementation(async (_config, { videoId, organizationId, lessonId }) => {
        voiced.add(videoId);
        const receipt = {
          v: 1,
          videoId,
          organizationId,
          lessonId,
          generatedAt: '2026-12-30T10:00:00.000Z',
          llm: { provider: 'example', model: 'example', promptTokens: 0, completionTokens: 0 },
          tts: { provider: 'example', model: 'example', characters: NARRATION }
        };
        const usageReceipt = { receipt, signature: signReceiptPayload(receipt, SERVICE_KEY) };

        return new Response(`event: done\ndata: ${JSON.stringify({ videoId, usageReceipt })}\n\n`);
      });
    });

    async function addSilentVideo(organizationId = accountId as string) {
      const lessonId = await addEntry(organizationId);

      return saveLessonVideoRef({
        organizationId,
        courseId: null,
        lessonId,
        serviceVideoId: `video-${randomUUID()}`,
        contentHash: 'a'.repeat(64),
        language: 'en',
        voiceEnabled: false
      });
    }

    type SilentVideo = Awaited<ReturnType<typeof addSilentVideo>>;

    async function addVoicesAtOnce(videos: SilentVideo[]) {
      const adding = videos.map((ref) => prepareStudioVoice({ ref, userId: teacher }));
      const results = await Promise.allSettled(adding);
      const voices = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
      const refusals = results.flatMap((result) => (result.status === 'rejected' ? [result.reason] : []));

      return { voices, refusals };
    }

    async function readToEnd(voice: Awaited<ReturnType<typeof prepareStudioVoice>>) {
      for await (const event of voice) expect(event.event).toBe('done');
    }

    it('adds no voice when many are asked for with credits for less than one', async () => {
      await leaveCredits(ONE_VOICE - 1);
      const videos = await Promise.all(Array.from({ length: 40 }, () => addSilentVideo()));
      const { voices, refusals } = await addVoicesAtOnce(videos);

      expect(voices).toHaveLength(0);
      for (const refusal of refusals) expect(refusal).toMatchObject(NO_CREDITS);
      expect(service.startStudioVoice).not.toHaveBeenCalled();
    });

    it('adds as many at once as the credits cover, in the account and its child organizations together', async () => {
      await leaveCredits(3 * ONE_VOICE);
      const ofAccount = await Promise.all(Array.from({ length: 5 }, () => addSilentVideo()));
      const ofChild = await Promise.all(Array.from({ length: 5 }, () => addSilentVideo(childId)));
      const { voices, refusals } = await addVoicesAtOnce([...ofAccount, ...ofChild]);

      expect(voices).toHaveLength(3);
      for (const refusal of refusals) expect(refusal).toMatchObject(NO_CREDITS);

      for (const voice of voices) await readToEnd(voice);
      await expect(start()).rejects.toMatchObject(NO_CREDITS);
    });

    it('shares the credits with a video that is being made', async () => {
      await leaveCredits(ONE_VIDEO + ONE_VOICE - 1);
      const [first, second] = [await addSilentVideo(), await addSilentVideo()];
      const making = await start();
      expect((await addVoicesAtOnce([first])).refusals).toMatchObject([NO_CREDITS]);

      service.startGeneration.mockClear();
      await finish(making);
      const { voices } = await addVoicesAtOnce([second]);
      expect(voices).toHaveLength(1);
      await expect(start()).rejects.toMatchObject(NO_CREDITS);
      await readToEnd(voices[0]);
    });

    it('holds nothing any more once the voice is charged', async () => {
      await leaveCredits(ONE_VIDEO + ONE_VOICE);
      const { voices } = await addVoicesAtOnce([await addSilentVideo()]);
      let making: LessonVideoRun | undefined;
      service.createPlayback.mockImplementationOnce(async () => {
        making = await start();

        return { token: 'token', playerUrl: 'p', expiresAt: 'later', voice: 'cloud' };
      });

      await readToEnd(voices[0]);
      await finish(making!);
    });

    it('holds nothing for a voice that failed', async () => {
      await leaveCredits(ONE_VOICE);
      const video = await addSilentVideo();
      service.startStudioVoice.mockResolvedValueOnce(new Response('event: op\ndata: {"seq":1}\n\n'));
      const { voices } = await addVoicesAtOnce([video]);
      await expect(readToEnd(voices[0])).rejects.toMatchObject({ code: ErrorCodes.LESSON_VIDEO_VOICE_FAILED });

      const again = await addVoicesAtOnce([video]);
      await readToEnd(again.voices[0]);
      expect(
        await db.select().from(schema.aiTokenUsage).where(eq(schema.aiTokenUsage.costUnits, ONE_VOICE))
      ).toHaveLength(1);
    });

    it('holds the most a video is expected to say when the service does not tell the script', async () => {
      service.getNarrationLength.mockResolvedValue(null);
      await leaveCredits(ONE_VOICE - 1);

      expect((await addVoicesAtOnce([await addSilentVideo()])).refusals).toMatchObject([NO_CREDITS]);
    });
  });

  describe('when a place is not renewed for too long', () => {
    async function loseEveryPlace() {
      const longAgo = new Date(Date.now() - 151_000).toISOString();
      await db.update(use).set({ seenAt: longAgo }).where(inArray(use.organizationId, organizationIds));
    }

    const made = async () => {
      const uses = await db.select().from(use).where(inArray(use.organizationId, organizationIds));

      return uses.filter(({ madeAt }) => madeAt !== null);
    };

    it('makes no third free video from places that went to others', async () => {
      const lost = [await start(), await start({ userId: colleague })];
      await loseEveryPlace();
      const taken = [await start(), await start({ userId: colleague })];

      const [first, ...later] = lost;
      await expect(finish(first)).rejects.toMatchObject({ code: ErrorCodes.UPGRADE_REQUIRED });
      for (const run of taken) await finish(run);
      for (const run of later) await expect(finish(run)).rejects.toMatchObject({ code: ErrorCodes.UPGRADE_REQUIRED });

      expect(await made()).toHaveLength(2);
      expect(
        await db.select().from(schema.lessonVideoRef).where(eq(schema.lessonVideoRef.organizationId, accountId))
      ).toHaveLength(2);
      const charges = and(
        inArray(schema.aiTokenUsage.orgId, organizationIds),
        eq(schema.aiTokenUsage.completionTokens, 1_000)
      );
      expect(await db.select().from(schema.aiTokenUsage).where(charges)).toHaveLength(2);
    });

    it('still finishes a free video when nobody took its place', async () => {
      const run = await start();
      await loseEveryPlace();
      await finish(run);

      expect(await made()).toHaveLength(1);
    });

    it('does not ask the service once the place is lost', async () => {
      service.supportsVideoLimits.mockImplementationOnce(async () => {
        await loseEveryPlace();

        return true;
      });

      await expect(start()).rejects.toMatchObject({ statusCode: 504 });
      expect(service.startGeneration).not.toHaveBeenCalled();
    });
  });

  it('makes a video of its own for each language of one regeneration key, and repeats each', async () => {
    await leaveCredits(10 * ONE_VIDEO);
    const assetId = await addEntry();
    const attempt = { assetId, regenerationKey: randomUUID() };
    const english = await finish(await start(attempt));
    const french = await finish(await start({ ...attempt, language: 'fr' }));

    expect(french.videoId).not.toBe(english.videoId);
    const keys = service.startGeneration.mock.calls.map(([, , , key]) => key);
    expect(new Set(keys).size).toBe(2);

    expect(await finish(await start(attempt))).toMatchObject({ videoId: english.videoId, cached: true });
    expect(await finish(await start({ ...attempt, language: 'fr' }))).toMatchObject({ videoId: french.videoId });
    expect(service.startGeneration).toHaveBeenCalledTimes(2);
  });
});

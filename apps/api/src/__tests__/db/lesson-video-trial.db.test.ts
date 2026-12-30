import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({
  startGeneration: vi.fn(),
  createPlayback: vi.fn(),
  supportsVideoLimits: vi.fn(),
  deleteVideo: vi.fn()
}));

vi.mock('@api/services/lesson-video/service-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api/services/lesson-video/service-client')>()),
  ...service
}));

import { prepareLessonVideo } from '@api/services/lesson-video/generate';
import { getLessonVideoMonth } from '@api/services/lesson-video/monthly-limit';
import { deleteLessonVideo } from '@api/services/lesson-video/read';
import { signReceiptPayload } from '@api/services/lesson-video/receipt';
import { env } from '@cio/core/config/env';
import { db } from '@cio/db/drizzle';
import { insertOrgEntitlementOverride } from '@cio/db/queries/limits';
import * as schema from '@cio/db/schema';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { startOfCurrentMonthUtc } from '@cio/utils/functions';
import { getPlanLimit, LESSON_VIDEO_TRIAL } from '@cio/utils/plans';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);
const SERVICE_KEY = 'service-key';
const USED_UP = { statusCode: 403, code: ErrorCodes.UPGRADE_REQUIRED, field: 'lessonVideos' };
const LIMITS = { maxNarrationCharacters: 800, maxEditCharacters: 800 };

describe.skipIf(!shouldRun)('the free videos of a plan without Video Maker (database)', () => {
  const accountId = randomUUID();
  const childId = randomUUID();
  const otherId = randomUUID();
  const organizationIds = [accountId, childId, otherId];
  const label = `lesson-video-trial-${accountId.slice(0, 8)}`;
  let teacher = '';
  let colleague = '';
  let unverified = '';

  async function addPerson(name: string, emailVerified: boolean) {
    const email = `${name}-${label}@trial.test`;
    const [user] = await db.insert(schema.user).values({ name, email, emailVerified }).returning();
    await db.insert(schema.profile).values({ id: user.id, fullname: name, username: `${name}-${label}`, email });

    return user.id;
  }

  beforeAll(async () => {
    vi.stubEnv('LESSON_VIDEO_SERVICE_URL', 'https://video.test');
    vi.stubEnv('LESSON_VIDEO_SERVICE_KEY', SERVICE_KEY);
    vi.stubEnv('LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS', '1500');
    teacher = await addPerson('teacher', true);
    colleague = await addPerson('colleague', true);
    unverified = await addPerson('unverified', false);
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    env.PUBLIC_IS_SELFHOSTED = 'false';
    service.supportsVideoLimits.mockResolvedValue(true);
    service.deleteVideo.mockResolvedValue(undefined);
    service.createPlayback.mockResolvedValue({ token: 'token', playerUrl: 'p', expiresAt: 'later', voice: 'browser' });
    service.startGeneration.mockImplementation(async (_config, { organizationId, lessonId }) => {
      const videoId = `video-${randomUUID()}`;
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
    });

    await db.insert(schema.organization).values([
      { id: accountId, name: label, siteName: label },
      { id: otherId, name: label, siteName: `${label}-other` }
    ]);
    await db
      .insert(schema.organization)
      .values({ id: childId, name: label, siteName: `${label}-child`, parentOrganizationId: accountId });
  });

  async function deleteOrganizations() {
    await db.delete(schema.aiTokenUsage).where(inArray(schema.aiTokenUsage.orgId, organizationIds));
    await db.delete(schema.lessonVideoCharge).where(inArray(schema.lessonVideoCharge.organizationId, organizationIds));
    await db.delete(schema.asset).where(inArray(schema.asset.organizationId, organizationIds));
    await db.delete(schema.organizationPlan).where(inArray(schema.organizationPlan.orgId, organizationIds));
    await db.delete(schema.organization).where(eq(schema.organization.id, childId));
    await db.delete(schema.organization).where(inArray(schema.organization.id, organizationIds));
  }

  afterEach(async () => {
    await deleteOrganizations();
    await db.delete(schema.lessonVideoUse).where(inArray(schema.lessonVideoUse.organizationId, organizationIds));
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    const people = [teacher, colleague, unverified];
    await db.delete(schema.profile).where(inArray(schema.profile.id, people));
    await db.delete(schema.user).where(inArray(schema.user.id, people));
  });

  async function setPlan(planName: 'BASIC' | 'STARTER' | 'EARLY_ADOPTER' | 'GROWTH', orgId = accountId) {
    await db.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, orgId));
    await db.insert(schema.organizationPlan).values({ orgId, planName, isActive: true });
  }

  interface Wanted {
    organizationId?: string;
    userId?: string;
    text?: string;
    force?: boolean;
    assetId?: string;
  }

  /** Makes a video from own text, for a new media library entry unless one is given. */
  async function make(wanted: Wanted = {}) {
    const { organizationId = accountId, userId = teacher, text = 'Leaves are green.', force = false } = wanted;
    const assetId = wanted.assetId ?? (await addEntry(organizationId));
    const run = await prepareLessonVideo({
      organizationId,
      userId,
      courseId: null,
      lessonId: assetId,
      lessonTitle: 'Leaves',
      courseTitle: '',
      ownText: text,
      language: 'en',
      theme: 'chalkboard',
      voice: 'browser',
      force,
      regenerationKey: force ? randomUUID() : undefined,
      viewer: 'team'
    });
    if (run.cached) return { assetId, ...run.event.data };

    let last: Record<string, unknown> = {};
    for await (const event of run.events) last = event.data;

    return { assetId, ...last };
  }

  async function addEntry(organizationId: string) {
    const entry = { organizationId, kind: 'video' as const, provider: 'video_maker', storageProvider: 'video_maker' };
    const [asset] = await db
      .insert(schema.asset)
      .values({ ...entry, isExternal: true, title: 'Leaves' })
      .returning();

    return asset.id;
  }

  const sent = () => service.startGeneration.mock.calls.map(([, body, , key]) => ({ body, key }));
  const month = (organizationId = accountId, userId = teacher) => getLessonVideoMonth(organizationId, userId);

  it.each(['BASIC', 'STARTER', 'EARLY_ADOPTER'] as const)('gives %s two videos in total', async (planName) => {
    await setPlan(planName);
    const trial = { maxTextLength: LESSON_VIDEO_TRIAL.maxTextLength, isEmailVerified: true, hasTriesLeft: true };
    expect(await month()).toMatchObject({ used: 0, limit: 2, trial });

    await make();
    expect(await month()).toMatchObject({ used: 1, limit: 2 });
    await make();

    await expect(make()).rejects.toMatchObject(USED_UP);
    expect(service.startGeneration).toHaveBeenCalledTimes(2);
    expect(await month()).toMatchObject({ used: 2, limit: 2 });
  });

  it('does not start again with a new month', async () => {
    await make();
    await make();
    const lastMonth = new Date(startOfCurrentMonthUtc().getTime() - 1).toISOString();
    await db
      .update(schema.lessonVideoUse)
      .set({ startedAt: lastMonth, madeAt: lastMonth })
      .where(eq(schema.lessonVideoUse.organizationId, accountId));

    await expect(make()).rejects.toMatchObject(USED_UP);
  });

  it('shares them between everyone in the account and its child organizations', async () => {
    await make({ organizationId: childId });
    await make({ userId: colleague });

    await expect(make({ organizationId: childId, userId: colleague })).rejects.toMatchObject(USED_UP);
    await expect(make()).rejects.toMatchObject(USED_UP);
  });

  it('gives a person no more in another organization, and none after deleting the first', async () => {
    await make();
    await make();

    await expect(make({ organizationId: otherId })).rejects.toMatchObject(USED_UP);
    expect(await month(otherId)).toMatchObject({ used: 2 });
    expect(await month(otherId, colleague)).toMatchObject({ used: 0 });

    await db.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, accountId));
    await db.delete(schema.aiTokenUsage).where(eq(schema.aiTokenUsage.orgId, accountId));
    await db.delete(schema.lessonVideoCharge).where(eq(schema.lessonVideoCharge.organizationId, accountId));
    await db.delete(schema.organization).where(eq(schema.organization.id, childId));
    await db.delete(schema.organization).where(eq(schema.organization.id, accountId));

    await expect(make({ organizationId: otherId })).rejects.toMatchObject(USED_UP);
  });

  it('does not hold the videos a person made on a plan with Video Maker against them elsewhere', async () => {
    await setPlan('GROWTH');
    await make();
    await make();
    await make();

    expect(await month(otherId)).toMatchObject({ used: 0, limit: 2 });
    await make({ organizationId: otherId });
  });

  it('refuses a person whose email address is not verified', async () => {
    await expect(make({ userId: unverified })).rejects.toMatchObject({
      statusCode: 403,
      code: ErrorCodes.EMAIL_NOT_VERIFIED
    });
    expect(service.startGeneration).not.toHaveBeenCalled();
    expect(await month(accountId, unverified)).toMatchObject({ used: 0, trial: { isEmailVerified: false } });

    await setPlan('GROWTH');
    await make({ userId: unverified });
  });

  it('counts a video made again, and gives nothing back for a deleted one', async () => {
    const { assetId } = await make();
    await make({ assetId, force: true });
    expect(await month()).toMatchObject({ used: 2 });

    await deleteLessonVideo({ organizationId: accountId, lessonId: assetId, language: 'en' });
    expect(await month()).toMatchObject({ used: 2 });
    await expect(make()).rejects.toMatchObject(USED_UP);
  });

  it('costs nothing when it fails', async () => {
    service.startGeneration.mockRejectedValueOnce(new Error('service down'));
    await expect(make()).rejects.toThrow('service down');
    service.startGeneration.mockResolvedValueOnce(new Response('event: op\ndata: {"seq":1}\n\n'));
    await expect(make()).rejects.toThrow();

    expect(await month()).toMatchObject({ used: 0 });
  });

  describe('when free videos fail', () => {
    const fail = () => service.startGeneration.mockResolvedValueOnce(new Response('event: op\ndata: {"seq":1}\n\n'));

    async function failTimes(howMany: number, wanted: Wanted = {}) {
      for (let tries = 0; tries < howMany; tries += 1) {
        fail();
        await expect(make(wanted)).rejects.toMatchObject({ code: ErrorCodes.LESSON_VIDEO_GENERATION_FAILED });
      }
    }

    it('stops after six tries, a made video included, with a free video left', async () => {
      await make();
      await failTimes(4);
      expect(await month()).toMatchObject({ used: 1, trial: { hasTriesLeft: true } });
      await failTimes(1);

      expect(await month()).toMatchObject({ used: 1, trial: { hasTriesLeft: false } });
      await expect(make()).rejects.toMatchObject({
        ...USED_UP,
        message: expect.stringContaining('failed too many times')
      });
      expect(service.startGeneration).toHaveBeenCalledTimes(6);

      await setPlan('GROWTH');
      await make();
    });

    it('counts the tries of an account and of a person in every account', async () => {
      await failTimes(3, { organizationId: childId });
      await failTimes(3);

      await expect(make({ userId: colleague })).rejects.toMatchObject(USED_UP);
      await expect(make({ organizationId: otherId })).rejects.toMatchObject(USED_UP);
      await make({ organizationId: otherId, userId: colleague });
    });

    it('lets a failed video be made again at once, and keeps its try', async () => {
      const assetId = await addEntry(accountId);
      await failTimes(5, { assetId });
      await make({ assetId });

      expect(await month()).toMatchObject({ used: 1, trial: { hasTriesLeft: false } });
    });

    it('gives the last try once to requests at the same moment', async () => {
      await failTimes(5);
      service.startGeneration.mockImplementation(async () => new Response('event: op\ndata: {"seq":1}\n\n'));
      await Promise.allSettled([make(), make({ organizationId: otherId }), make({ organizationId: childId })]);

      expect(service.startGeneration).toHaveBeenCalledTimes(6);
    });

    it('counts no try when the service was not asked or refused before it began', async () => {
      service.supportsVideoLimits.mockResolvedValue(false);
      for (let tries = 0; tries < 7; tries += 1) await expect(make()).rejects.toThrow();
      service.supportsVideoLimits.mockResolvedValue(true);
      service.startGeneration.mockRejectedValue(new AppError('Not now', 'RATE_LIMITED', 502));
      for (let tries = 0; tries < 7; tries += 1) await expect(make()).rejects.toThrow('Not now');
      expect(await month()).toMatchObject({ trial: { hasTriesLeft: true } });

      service.startGeneration.mockRejectedValue(
        new AppError('unreachable', ErrorCodes.LESSON_VIDEO_SERVICE_ERROR, 503)
      );
      for (let tries = 0; tries < 6; tries += 1) await expect(make()).rejects.toThrow('unreachable');
      expect(await month()).toMatchObject({ used: 0, trial: { hasTriesLeft: false } });
    });

    it('counts the try of a request that died', async () => {
      const asked = new Date(Date.now() - 10 * 60_000).toISOString();
      const died = { accountOrgId: accountId, organizationId: accountId, userId: teacher, isTrial: true };
      const place = { ...died, lessonId: randomUUID(), language: 'en', startedAt: asked, seenAt: asked };
      await db.insert(schema.lessonVideoUse).values(Array.from({ length: 6 }, () => ({ ...place, askedAt: asked })));

      await expect(make()).rejects.toMatchObject(USED_UP);
    });
  });

  it.each([
    ['one account', () => [{ userId: teacher }, { userId: colleague, organizationId: childId }]],
    ['one person in two accounts', () => [{}, { organizationId: otherId }]]
  ])('gives the last one once to two requests of %s', async (_case, requests) => {
    await make();
    const answers = await Promise.allSettled([...requests(), ...requests()].map((wanted) => make(wanted)));
    const refused = answers.filter((answer) => answer.status === 'rejected');

    expect(refused).toHaveLength(3);
    for (const { reason } of refused) expect(reason).toMatchObject(USED_UP);
    expect(service.startGeneration).toHaveBeenCalledTimes(2);
  });

  it('makes a video from 3,000 characters and refuses one more before the service is called', async () => {
    await make({ text: 'a'.repeat(3_000) });

    await expect(make({ text: 'a'.repeat(3_001) })).rejects.toMatchObject({
      statusCode: 400,
      code: ErrorCodes.LESSON_VIDEO_TEXT_TOO_LONG,
      message: 'This text has 3,001 characters. A free video is made from at most 3,000.'
    });
    await expect(make({ text: 'a'.repeat(20_000) })).rejects.toMatchObject({
      message: expect.stringContaining('20,000')
    });
    expect(service.startGeneration).toHaveBeenCalledTimes(1);
    expect(service.supportsVideoLimits).toHaveBeenCalledTimes(1);
    expect(await month()).toMatchObject({ used: 1 });

    await setPlan('GROWTH');
    await make({ text: 'a'.repeat(3_001) });
  });

  it('sends the limits with every free video, under a key of their own, and none after an upgrade', async () => {
    const { assetId } = await make();
    await make({ assetId, force: true });
    await setPlan('GROWTH');
    await make({ assetId, force: true });
    await make({ assetId, text: 'Leaves are red.' });

    expect(sent().map(({ body }) => body.limits)).toEqual([LIMITS, LIMITS, undefined, undefined]);
    expect(sent()[1].key).toMatch(/-800-800$/);
    expect(sent()[2].key).not.toMatch(/-800-800$/);
    expect(service.supportsVideoLimits).toHaveBeenCalledTimes(2);
  });

  it('is not made by a service that does not keep to the limits', async () => {
    service.supportsVideoLimits.mockResolvedValue(false);

    await expect(make()).rejects.toMatchObject({
      statusCode: 503,
      code: ErrorCodes.LESSON_VIDEO_TRIAL_UNAVAILABLE
    });
    expect(service.startGeneration).not.toHaveBeenCalled();
    expect(await month()).toMatchObject({ used: 0 });

    await setPlan('GROWTH');
    await make();
  });

  it('uses the AI credits of the plan, and is refused when they are used up', async () => {
    await make();
    const charged = () => db.select().from(schema.aiTokenUsage).where(eq(schema.aiTokenUsage.orgId, accountId));
    expect(await charged()).toHaveLength(1);

    const spent = { orgId: accountId, userId: teacher, courseId: accountId, model: 'spent' };
    const costUnits = getPlanLimit('aiTokens', 'BASIC');
    await db.insert(schema.aiTokenUsage).values({ ...spent, promptTokens: 0, completionTokens: 0, costUnits });

    await expect(make()).rejects.toMatchObject({ statusCode: 402, code: 'TOKEN_LIMIT_REACHED' });
    expect(await month()).toMatchObject({ used: 1 });
  });

  it('gives way to a number of videos the account was given, without the limits', async () => {
    await setPlan('STARTER');
    await insertOrgEntitlementOverride({
      orgId: accountId,
      limitKey: 'lessonVideos',
      amount: 5,
      expiresAt: null,
      note: label
    });

    expect(await month()).toMatchObject({ used: 0, limit: 5, trial: null });
    await make();
    expect(sent()[0].body.limits).toBeUndefined();
  });

  it('does not apply to a self-hosted instance', async () => {
    env.PUBLIC_IS_SELFHOSTED = 'true';

    for (let made = 0; made < 3; made += 1) await make({ userId: unverified });
    expect(await month()).toMatchObject({ used: 3, limit: null, trial: null });
    expect(service.supportsVideoLimits).not.toHaveBeenCalled();
  });

  it('asks the service what it supports without holding the account', async () => {
    let release = () => {};
    service.supportsVideoLimits.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => (release = resolve));

      return true;
    });
    const slow = make();
    await vi.waitFor(() => expect(service.supportsVideoLimits).toHaveBeenCalled());
    const isFree = await Promise.race([
      db.transaction(async (tx) => {
        await tx.select().from(schema.organization).where(eq(schema.organization.id, accountId)).for('update');

        return true;
      }),
      setTimeout(3_000, false)
    ]);
    release();
    await slow;

    expect(isFree).toBe(true);
  });
});

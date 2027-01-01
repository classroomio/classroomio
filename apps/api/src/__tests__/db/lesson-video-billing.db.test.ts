import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { and, eq, ne } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const charging = vi.hoisted(() => ({ isBroken: false }));

vi.mock('@cio/core/services/agent/usage', async (importOriginal) => {
  const original = await importOriginal<typeof import('@cio/core/services/agent/usage')>();

  return {
    ...original,
    recordFlatCostUnits: async (...charge: Parameters<typeof original.recordFlatCostUnits>) => {
      if (charging.isBroken) throw new Error('The voice cannot be charged');

      return original.recordFlatCostUnits(...charge);
    }
  };
});

import { chargeLessonVideo, noteLessonVideoReceipt } from '@api/services/lesson-video/billing';
import { attachLessonVideoBlock, enrichLessonVideoBlocks } from '@api/services/lesson-video/blocks';
import { prepareLessonVideo, prepareStudioVoice } from '@api/services/lesson-video/generate';
import { deleteLessonVideo, getLessonVideoForLesson } from '@api/services/lesson-video/read';
import { signReceiptPayload } from '@api/services/lesson-video/receipt';
import { buildLessonVideoSource } from '@api/services/lesson-video/source';
import { getTeamLeaderboard } from '@cio/core/services/agent/usage';
import { createLessonBlock } from '@cio/core/services/block/block';
import { db } from '@cio/db/drizzle';
import { getLessonVideoRefByServiceVideoId, saveLessonVideoRef } from '@cio/db/queries/lesson-video-ref';
import * as schema from '@cio/db/schema';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const SERVICE_KEY = 'service-key';
const TOKENS = 2800;
const CHARACTERS = 1000;
const VOICE_UNITS = 1500;
const START_BALANCE = 1_000_000;
const ALLOWANCE_IS_SPENT = 'allowance-is-spent';
const OTHER_TOKENS = 3000;

type Reply = (response: ServerResponse, videoId: string) => Promise<void> | void;

function writeEvent(response: ServerResponse, event: string, data: unknown) {
  response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

describe.skipIf(!shouldRun)('charging a lesson video (database)', () => {
  const organizationId = randomUUID();
  const label = `lesson-video-billing-${organizationId.slice(0, 8)}`;
  const missingVideos = new Set<string>();
  let server: Server;
  let reply: Reply;
  let generations = 0;
  let voiceCalls = 0;
  let voiceReply: Reply;
  let beforeDelete = async () => {};
  const voices = new Map<string, 'cloud' | 'browser'>();
  let userId = '';
  let groupId = '';
  let courseId = '';
  let lessonId = '';
  let videoId = '';

  function receipt(
    options: { tokens?: number; characters?: number; videoId?: string; generatedAt?: string; name?: string } = {}
  ) {
    const tokens = options.tokens ?? TOKENS;
    const characters = options.characters ?? CHARACTERS;
    const name = options.name ?? 'example';
    const payload = {
      v: 1,
      videoId: options.videoId ?? videoId,
      organizationId,
      lessonId,
      generatedAt: options.generatedAt ?? '2026-12-19T09:00:00.000Z',
      llm: { provider: name, model: name, promptTokens: tokens, completionTokens: 0 },
      tts: { provider: name, model: name, characters }
    };

    return { receipt: payload, signature: signReceiptPayload(payload, SERVICE_KEY) };
  }

  const madeAgain = () => receipt({ tokens: OTHER_TOKENS, generatedAt: '2026-12-20T09:00:00.000Z' });
  const replayReceipt = () => receipt({ characters: 0, generatedAt: '2026-12-19T09:05:00.000Z' });

  async function noteAndSave(usageReceipt: ReturnType<typeof receipt>) {
    const serviceVideoId = usageReceipt.receipt.videoId;
    const charge = await noteLessonVideoReceipt({
      organizationId,
      userId,
      courseId,
      lessonId,
      serviceVideoId,
      serviceKey: SERVICE_KEY,
      receipt: usageReceipt
    });
    await saveLessonVideoRef({
      organizationId,
      courseId,
      lessonId,
      serviceVideoId,
      contentHash: 'a'.repeat(64),
      language: 'en',
      generatedAt: charge?.generatedAt
    });

    return charge;
  }

  async function saveAndCharge(usageReceipt: ReturnType<typeof receipt>) {
    const charge = await noteAndSave(usageReceipt);

    return charge ? chargeLessonVideo(charge.id) : false;
  }

  const setVoiceUnits = () => (process.env.LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS = String(VOICE_UNITS));
  const failCharging = () => (charging.isBroken = true);
  const repairCharging = () => (charging.isBroken = false);
  const readRef = () => getLessonVideoRefByServiceVideoId({ organizationId, serviceVideoId: videoId });
  const publish = () =>
    db
      .update(schema.lessonVideoRef)
      .set({ status: 'published' })
      .where(eq(schema.lessonVideoRef.serviceVideoId, videoId));

  async function generate(options: { force?: boolean; signal?: AbortSignal } = {}) {
    const run = await prepareLessonVideo({
      organizationId,
      userId,
      courseId,
      lessonId,
      lessonTitle: 'Leaves',
      courseTitle: 'Biology',
      language: 'en',
      theme: 'chalkboard',
      voice: 'cloud',
      force: options.force ?? false,
      regenerationKey: options.force ? randomUUID() : undefined,
      viewer: 'team',
      signal: options.signal
    });
    if (run.cached) return [run.event.event];

    const events: string[] = [];
    for await (const event of run.events) events.push(event.event);

    return events;
  }

  const open = () => getLessonVideoForLesson({ organizationId, lessonId, language: 'en', viewer: 'team' });
  const remove = () => deleteLessonVideo({ organizationId, lessonId, language: 'en' });

  async function charged() {
    const rows = await db
      .select()
      .from(schema.aiTokenUsage)
      .where(and(eq(schema.aiTokenUsage.courseId, courseId), ne(schema.aiTokenUsage.model, ALLOWANCE_IS_SPENT)));
    const [{ balance }] = await db
      .select()
      .from(schema.aiCreditBalance)
      .where(eq(schema.aiCreditBalance.orgId, organizationId));
    const unitsOf = (isVoice: boolean) =>
      rows
        .filter((row) => (row.promptTokens + row.completionTokens === 0) === isVoice)
        .reduce((total, row) => total + Number(row.costUnits), 0);

    return { tokens: unitsOf(false), voice: unitsOf(true), credits: START_BALANCE - balance };
  }

  const once = { tokens: TOKENS, voice: VOICE_UNITS, credits: TOKENS + VOICE_UNITS };
  const nothing = { tokens: 0, voice: 0, credits: 0 };
  const onceEach = {
    tokens: TOKENS + OTHER_TOKENS,
    voice: 2 * VOICE_UNITS,
    credits: TOKENS + OTHER_TOKENS + 2 * VOICE_UNITS
  };

  function finish(usageReceipt: () => ReturnType<typeof receipt>): Reply {
    return (response) => {
      writeEvent(response, 'op', { seq: 1 });
      writeEvent(response, 'done', {
        videoId: usageReceipt().receipt.videoId,
        usageReceipt: usageReceipt(),
        playback: { token: 'token' }
      });
      response.end();
    };
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const path = request.url ?? '';
    for await (const _chunk of request);

    if (path === '/v1/generations') {
      generations += 1;
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      await reply(response, videoId);

      return;
    }

    const [, , , requestedId, action] = path.split('/');

    if (action === 'voice') {
      voiceCalls += 1;
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      await voiceReply(response, requestedId);

      return;
    }

    if (request.method === 'DELETE') await beforeDelete();

    const isMissing = missingVideos.has(requestedId);
    response.writeHead(isMissing ? 404 : 200, { 'content-type': 'application/json' });
    response.end(
      JSON.stringify(
        isMissing ? { error: { code: 'VIDEO_NOT_FOUND' } } : { token: 'token', voice: voices.get(requestedId) }
      )
    );
  }

  beforeAll(async () => {
    server = createServer((request, response) => void handle(request, response));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    process.env.LESSON_VIDEO_SERVICE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    process.env.LESSON_VIDEO_SERVICE_KEY = SERVICE_KEY;

    const email = `${label}@billing.test`;
    const [user] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    userId = user.id;
    await db.insert(schema.profile).values({ id: userId, fullname: label, username: label, email });
    await db.insert(schema.organization).values({ id: organizationId, name: label, siteName: label });
    await db.insert(schema.organizationPlan).values({ orgId: organizationId, planName: 'SCALE', isActive: true });
    const [group] = await db.insert(schema.group).values({ name: label, organizationId }).returning();
    groupId = group.id;
  });

  beforeEach(async () => {
    repairCharging();
    setVoiceUnits();
    generations = 0;
    voiceCalls = 0;
    beforeDelete = async () => {};
    voices.clear();
    missingVideos.clear();
    videoId = `video-${randomUUID()}`;
    const slug = randomUUID();
    const [course] = await db
      .insert(schema.course)
      .values({ title: 'Biology', description: '', groupId, slug, isPublished: true, status: 'ACTIVE' })
      .returning();
    courseId = course.id;
    const [lesson] = await db.insert(schema.lesson).values({ courseId, title: 'Leaves', slug, order: 1 }).returning();
    lessonId = lesson.id;
    await createLessonBlock(
      lessonId,
      { type: 'note', data: {}, content: '<p>Leaves are green.</p>', locale: 'en' },
      { actorProfileId: userId }
    );
    await db.insert(schema.aiTokenUsage).values({
      orgId: organizationId,
      userId,
      courseId,
      promptTokens: 0,
      completionTokens: 0,
      costUnits: 1_000_000_000,
      model: ALLOWANCE_IS_SPENT
    });
    await db.insert(schema.aiCreditBalance).values({ orgId: organizationId, balance: START_BALANCE });
    reply = finish(receipt);
  });

  afterEach(async () => {
    await db.delete(schema.aiTokenUsage).where(eq(schema.aiTokenUsage.orgId, organizationId));
    await db.delete(schema.aiCreditBalance).where(eq(schema.aiCreditBalance.orgId, organizationId));
    await db.delete(schema.lessonVideoCharge).where(eq(schema.lessonVideoCharge.organizationId, organizationId));
    await db.delete(schema.lesson).where(eq(schema.lesson.id, lessonId));
    await db.delete(schema.course).where(eq(schema.course.id, courseId));
  });

  afterAll(async () => {
    server.close();
    delete process.env.LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS;
    await db.delete(schema.group).where(eq(schema.group.id, groupId));
    await db.delete(schema.organizationPlan).where(eq(schema.organizationPlan.orgId, organizationId));
    await db.delete(schema.organization).where(eq(schema.organization.id, organizationId));
    await db.delete(schema.profile).where(eq(schema.profile.id, userId));
    await db.delete(schema.user).where(eq(schema.user.id, userId));
  });

  it('charges a finished generation once, and nothing for playing or asking for it again', async () => {
    expect(await generate()).toEqual(['op', 'done']);
    expect(await generate()).toEqual(['done']);
    await open();

    expect(generations).toBe(1);
    expect(await charged()).toEqual(once);
  });

  it('charges nothing when only half of a charge can be written, and all of it once on the next read', async () => {
    failCharging();
    await generate();
    await open();

    expect(await charged()).toEqual(nothing);

    repairCharging();
    await open();
    await open();

    expect(await charged()).toEqual(once);
  });

  it('charges once when the same receipt arrives many times at once', async () => {
    await Promise.all(Array.from({ length: 25 }, () => saveAndCharge(receipt())));

    expect(await charged()).toEqual(once);
  });

  it('charges once when a repeated request replays the video under a new signature', async () => {
    await saveAndCharge(receipt());
    await saveAndCharge(replayReceipt());

    expect(await charged()).toEqual(once);
  });

  it.each([0, CHARACTERS])(
    'charges once and stays published when a replay names the model differently and reports %i characters',
    async (characters) => {
      await saveAndCharge(receipt({ name: 'old-name' }));
      await publish();
      await saveAndCharge(receipt({ name: 'new-name', characters, generatedAt: '2026-12-26T22:00:00.000Z' }));
      await open();

      expect((await readRef())?.status).toBe('published');
      expect(await charged()).toEqual(once);
    }
  );

  it('charges the voice of a video whose replay was recorded before the first answer', async () => {
    await saveAndCharge(replayReceipt());
    await saveAndCharge(receipt());
    await open();

    expect(await charged()).toEqual(once);
  });

  it('charges once when a request that lost its place and the next one finish at the same time', async () => {
    let bothAsked = () => {};
    const asked = new Promise<void>((resolve) => (bothAsked = resolve));
    reply = async (response, id) => {
      const answer = generations === 1 ? receipt : replayReceipt;
      if (generations === 2) bothAsked();
      await asked;
      await finish(answer)(response, id);
    };

    const first = generate();
    await vi.waitFor(() => expect(generations).toBe(1));
    const longAgo = new Date(Date.now() - 60 * 60_000).toISOString();
    await db
      .update(schema.lessonVideoUse)
      .set({ seenAt: longAgo })
      .where(eq(schema.lessonVideoUse.organizationId, organizationId));
    await Promise.all([first, generate()]);
    await open();

    expect(generations).toBe(2);
    expect(await charged()).toEqual(once);
  });

  it('charges an older video that is still owed after a newer one was charged', async () => {
    failCharging();
    await generate();
    repairCharging();
    videoId = `${videoId}-again`;
    await generate({ force: true });
    await open();

    expect(await charged()).toEqual({
      tokens: 2 * TOKENS,
      voice: 2 * VOICE_UNITS,
      credits: 2 * (TOKENS + VOICE_UNITS)
    });
  });

  it('charges what is still owed for a video before it is deleted', async () => {
    failCharging();
    await generate();
    repairCharging();
    await remove();

    expect(await charged()).toEqual(once);
  });

  it('charges a video made again under the same id, and keeps it a draft', async () => {
    await generate();
    await publish();
    missingVideos.add(videoId);
    reply = finish(madeAgain);
    await generate();

    expect((await readRef())?.status).toBe('draft');
    expect(await charged()).toEqual(onceEach);
  });

  it('charges both generations when the first was still owed as the video was made again under the same id', async () => {
    failCharging();
    await generate();
    missingVideos.add(videoId);
    reply = finish(madeAgain);
    await generate();
    repairCharging();
    await open();

    expect(await charged()).toEqual(onceEach);
  });

  it('neither charges nor unpublishes for an old receipt that arrives after the video was made again', async () => {
    await saveAndCharge(receipt());
    await saveAndCharge(madeAgain());
    await publish();
    await saveAndCharge(receipt());

    expect((await readRef())?.status).toBe('published');
    expect(await charged()).toEqual(onceEach);
  });

  it('charges an old receipt that was never charged, and leaves the newer video published', async () => {
    await saveAndCharge(madeAgain());
    await publish();
    await saveAndCharge(receipt());

    expect((await readRef())?.status).toBe('published');
    expect(await charged()).toEqual(onceEach);
  });

  it('charges a video made again after it was deleted, even when it used exactly as much', async () => {
    await generate();
    await remove();
    await generate();

    expect(await charged()).toEqual({
      tokens: 2 * TOKENS,
      voice: 2 * VOICE_UNITS,
      credits: 2 * (TOKENS + VOICE_UNITS)
    });
  });

  it('keeps the debt of a video that is deleted while charging fails', async () => {
    failCharging();
    await generate();
    await remove();
    repairCharging();

    expect(await charged()).toEqual(nothing);

    await open();

    expect(await charged()).toEqual(once);
  });

  it('keeps the debt of a video whose lesson is deleted', async () => {
    failCharging();
    await generate();
    repairCharging();
    await db.delete(schema.lesson).where(eq(schema.lesson.id, lessonId));
    await open();

    expect(await charged()).toEqual(once);
  });

  it('charges a genuine receipt after a forged one for the same video', async () => {
    await saveAndCharge({ ...receipt(), signature: 'a'.repeat(64) });

    expect(await charged()).toEqual(nothing);

    await saveAndCharge(receipt());

    expect(await charged()).toEqual(once);
  });

  it('makes no video without the voice units, and still plays the one there is', async () => {
    await generate();
    delete process.env.LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS;

    expect(await generate()).toEqual(['done']);
    await expect(generate({ force: true })).rejects.toMatchObject({
      statusCode: 501,
      code: 'LESSON_VIDEO_UNAVAILABLE'
    });
    expect(generations).toBe(1);
  });

  it('charges nothing without the voice units, and all of it once they are set', async () => {
    const charge = await noteAndSave(receipt());
    delete process.env.LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS;

    expect(await chargeLessonVideo(charge!.id)).toBe(false);
    expect(await charged()).toEqual(nothing);

    setVoiceUnits();
    await open();

    expect(await charged()).toEqual(once);
  });

  it('names every charge Video Maker, in the rows and on the credits page', async () => {
    await db.delete(schema.aiTokenUsage).where(eq(schema.aiTokenUsage.orgId, organizationId));
    await generate();
    const rows = await db.select().from(schema.aiTokenUsage).where(eq(schema.aiTokenUsage.orgId, organizationId));
    const { entries } = await getTeamLeaderboard(organizationId);

    expect(rows.map((row) => row.model)).toEqual(['Video Maker', 'Video Maker']);
    expect(entries.map((entry) => entry.favoriteModel)).toEqual(['Video Maker']);
  });

  it('keeps what is owed when an edited video is replayed without its usage', async () => {
    await noteAndSave(receipt());
    await saveAndCharge(receipt({ tokens: 0, characters: 0, generatedAt: '2026-12-19T10:00:00.000Z' }));
    await open();

    expect(await charged()).toEqual(once);
  });

  it('charges nothing for a generation that fails', async () => {
    reply = (response) => {
      writeEvent(response, 'op', { seq: 1 });
      writeEvent(response, 'error', { code: 'GENERATION_FAILED', message: 'Failed' });
      response.end();
    };

    await expect(generate()).rejects.toMatchObject({ code: 'LESSON_VIDEO_GENERATION_FAILED' });
    expect(await charged()).toEqual(nothing);
  });

  it('saves and charges a generation that is cancelled after the service began', async () => {
    const cancel = new AbortController();
    reply = async (response, id) => {
      writeEvent(response, 'op', { seq: 1 });
      cancel.abort();
      await new Promise((resolve) => setTimeout(resolve, 50));
      await finish(() => receipt())(response, id);
    };

    await generate({ signal: cancel.signal });

    expect(await readRef()).toMatchObject({ status: 'draft' });
    expect(await charged()).toEqual(once);
  });

  it('never starts a generation for a request that was cancelled before it', async () => {
    await expect(generate({ signal: AbortSignal.abort() })).rejects.toThrow();

    expect(generations).toBe(0);
    expect(await charged()).toEqual(nothing);
  });

  describe('turning the studio voice on for a video the browser reads', () => {
    const withoutVoice = { tokens: TOKENS, voice: 0, credits: TOKENS };

    async function turnVoiceOn() {
      const ref = await readRef();
      const events = [];
      for await (const event of await prepareStudioVoice({ ref: ref!, userId })) events.push(event);

      return events;
    }

    const giveVoice: Reply = (response, id) => {
      voices.set(id, 'cloud');
      finish(() => receipt({ videoId: id }))(response, id);
    };

    beforeEach(async () => {
      voiceReply = giveVoice;
      await saveAndCharge(receipt({ characters: 0 }));
      await db
        .update(schema.lessonVideoRef)
        .set({ voiceEnabled: false })
        .where(eq(schema.lessonVideoRef.serviceVideoId, videoId));
      voices.set(videoId, 'browser');
    });

    it('charges the voice alone, keeps the video published and saves the setting', async () => {
      await publish();

      expect(await turnVoiceOn()).toMatchObject([
        { event: 'done', data: { videoId, status: 'published', metered: true, playback: { voice: 'cloud' } } }
      ]);
      expect(await readRef()).toMatchObject({ status: 'published', voiceEnabled: true });
      expect((await open())?.voice).toBe(true);
      expect(generations).toBe(0);
      expect(await charged()).toEqual(once);
    });

    it('charges one voice when two teachers turn it on at the same time', async () => {
      let bothAsked = () => {};
      const asked = new Promise<void>((resolve) => (bothAsked = resolve));
      voiceReply = async (response, id) => {
        if (voiceCalls === 2) bothAsked();
        await asked;
        await giveVoice(response, id);
      };

      await Promise.all([turnVoiceOn(), turnVoiceOn()]);

      expect(voiceCalls).toBe(2);
      expect(await charged()).toEqual(once);
    });

    it('asks for no second voice when it is turned off and on again', async () => {
      await turnVoiceOn();
      await db
        .update(schema.lessonVideoRef)
        .set({ voiceEnabled: false })
        .where(eq(schema.lessonVideoRef.lessonId, lessonId));
      await turnVoiceOn();

      expect((await readRef())?.voiceEnabled).toBe(true);
      expect(voiceCalls).toBe(1);
      expect(await charged()).toEqual(once);
    });

    it('keeps the browser voice when the service fails, and charges once when it works later', async () => {
      voiceReply = (response) => {
        writeEvent(response, 'error', { code: 'PROVIDER_UNAVAILABLE', message: 'Failed' });
        response.end();
      };

      await expect(turnVoiceOn()).rejects.toMatchObject({ code: 'LESSON_VIDEO_VOICE_FAILED' });
      expect((await open())?.voice).toBe(false);
      expect(await charged()).toEqual(withoutVoice);

      voiceReply = giveVoice;
      await turnVoiceOn();

      expect(await charged()).toEqual(once);
    });

    it('keeps the browser voice when the service finishes without making one', async () => {
      voiceReply = finish(() => receipt({ characters: 0 }));

      await expect(turnVoiceOn()).rejects.toMatchObject({ code: 'LESSON_VIDEO_VOICE_FAILED' });
      expect((await readRef())?.voiceEnabled).toBe(false);
      expect(await charged()).toEqual(withoutVoice);
    });

    it('charges a voice whose answer was lost the next time it is turned on', async () => {
      voiceReply = (response, id) => {
        voices.set(id, 'cloud');
        response.destroy();
      };

      await expect(turnVoiceOn()).rejects.toMatchObject({ code: 'LESSON_VIDEO_VOICE_FAILED' });
      expect(await charged()).toEqual(withoutVoice);

      voiceReply = giveVoice;
      await turnVoiceOn();
      await turnVoiceOn();

      expect(await charged()).toEqual(once);
    });

    it('counts a stream that ends without its final answer as a failure, and charges once when asked again', async () => {
      voiceReply = (response, id) => {
        voices.set(id, 'cloud');
        writeEvent(response, 'op', { seq: 1 });
        response.end();
      };

      await expect(turnVoiceOn()).rejects.toMatchObject({ code: 'LESSON_VIDEO_VOICE_FAILED' });
      expect((await open())?.voice).toBe(false);
      expect(await charged()).toEqual(withoutVoice);

      const lesson = {
        organizationId,
        lessonId,
        lessonTitle: 'Leaves',
        courseTitle: 'Biology',
        language: 'en' as const
      };
      const { hash } = await buildLessonVideoSource(lesson);
      await db
        .update(schema.lessonVideoRef)
        .set({ contentHash: hash })
        .where(eq(schema.lessonVideoRef.serviceVideoId, videoId));
      voiceReply = giveVoice;
      await generate();
      await generate();
      await turnVoiceOn();

      expect((await readRef())?.voiceEnabled).toBe(true);
      expect(generations).toBe(0);
      expect(await charged()).toEqual(once);
    });

    it('keeps the video while its voice is made, and charges the voice alone', async () => {
      let finishVoice = () => {};
      const voiceMade = new Promise<void>((resolve) => (finishVoice = resolve));
      voiceReply = async (response, id) => {
        await voiceMade;
        await giveVoice(response, id);
      };
      const turnedOn = turnVoiceOn();
      await vi.waitFor(() => expect(voiceCalls).toBe(1));

      const removal = await remove().catch((error) => error);
      finishVoice();
      await turnedOn.catch(() => {});

      expect(await charged()).toEqual(once);
      expect(removal).toMatchObject({ statusCode: 409, code: 'LESSON_VIDEO_VOICE_IN_PROGRESS' });

      await remove();

      expect(await readRef()).toBeNull();
      expect(await charged()).toEqual(once);
    });

    it.each([
      { minutesAgo: 1, isDeleted: false },
      { minutesAgo: 20, isDeleted: true }
    ])('is deleted $isDeleted when a voice request died $minutesAgo minutes ago', async ({ minutesAgo, isDeleted }) => {
      const ref = await readRef();
      const startedAt = new Date(Date.now() - minutesAgo * 60_000).toISOString();
      await db.insert(schema.lessonVideoVoiceClaim).values({ lessonVideoRefId: ref!.id, startedAt });
      await remove().catch(() => {});

      expect((await readRef()) === null).toBe(isDeleted);
    });

    it('keeps the video while a voice takes longer than a claim lasts', async () => {
      let finishVoice = () => {};
      const voiceMade = new Promise<void>((resolve) => (finishVoice = resolve));
      voiceReply = async (response, id) => {
        await voiceMade;
        await giveVoice(response, id);
      };
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });

      try {
        const turnedOn = turnVoiceOn();
        await vi.waitFor(() => expect(voiceCalls).toBe(1));
        const claims = schema.lessonVideoVoiceClaim;
        const ref = await readRef();
        const longAgo = new Date(Date.now() - 20 * 60_000).toISOString();
        await db.update(claims).set({ startedAt: longAgo }).where(eq(claims.lessonVideoRefId, ref!.id));
        vi.advanceTimersByTime(60_000);
        await vi.waitFor(async () => {
          const [claim] = await db.select().from(claims).where(eq(claims.lessonVideoRefId, ref!.id));
          expect(Date.parse(claim.startedAt)).toBeGreaterThan(Date.parse(longAgo));
        });

        await expect(remove()).rejects.toMatchObject({ code: 'LESSON_VIDEO_VOICE_IN_PROGRESS' });

        finishVoice();
        await turnedOn;

        expect(await charged()).toEqual(once);
      } finally {
        finishVoice();
        vi.useRealTimers();
      }
    });

    it('can be deleted after its voice failed', async () => {
      voiceReply = (response) => {
        writeEvent(response, 'error', { code: 'PROVIDER_UNAVAILABLE', message: 'Failed' });
        response.end();
      };
      await expect(turnVoiceOn()).rejects.toMatchObject({ code: 'LESSON_VIDEO_VOICE_FAILED' });
      await remove();

      expect(await readRef()).toBeNull();
    });

    it('asks for no voice once the video is being deleted, and charges nothing again', async () => {
      let finishDelete = () => {};
      let deleting = () => {};
      const deleteStarted = new Promise<void>((resolve) => (deleting = resolve));
      const deleteReleased = new Promise<void>((resolve) => (finishDelete = resolve));
      beforeDelete = async () => {
        deleting();
        await deleteReleased;
      };
      const removal = remove();
      await deleteStarted;
      const turnedOn = turnVoiceOn().catch((error) => error);
      await new Promise((resolve) => setTimeout(resolve, 300));
      finishDelete();
      await removal;

      expect(await turnedOn).toMatchObject({ code: 'LESSON_VIDEO_VOICE_FAILED' });
      expect(voiceCalls).toBe(0);
      expect(await charged()).toEqual(withoutVoice);
    });

    it('asks for no voice without credits', async () => {
      await db
        .update(schema.aiCreditBalance)
        .set({ balance: 0 })
        .where(eq(schema.aiCreditBalance.orgId, organizationId));

      await expect(turnVoiceOn()).rejects.toMatchObject({ code: 'TOKEN_LIMIT_REACHED' });
      expect(voiceCalls).toBe(0);
    });

    it('asks for no voice without the voice units', async () => {
      delete process.env.LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS;

      await expect(turnVoiceOn()).rejects.toMatchObject({ statusCode: 501 });
      expect(voiceCalls).toBe(0);
    });

    it('asks for no voice when a teacher or a student only reads the video', async () => {
      await publish();
      await db
        .update(schema.lessonVideoRef)
        .set({ voiceEnabled: true })
        .where(eq(schema.lessonVideoRef.lessonId, lessonId));
      const { block } = await attachLessonVideoBlock({ courseId, lessonId, language: 'en', actorProfileId: userId });
      const [forTeam] = await enrichLessonVideoBlocks([block], { courseId, viewer: 'team' });
      const [forStudent] = await enrichLessonVideoBlocks([block], { courseId, viewer: 'student' });

      expect((await open())?.voice).toBe(false);
      expect(forTeam.data.voice).toBe(false);
      expect(forStudent.data.voice).toBe(false);
      expect(voiceCalls).toBe(0);
      expect(await charged()).toEqual(withoutVoice);
    });

    it('voices the stored video when the lesson is asked for with the studio voice', async () => {
      reply = finish(() => receipt({ characters: 0 }));
      voices.clear();
      await remove();
      await generate();
      voices.set(videoId, 'browser');

      expect(await generate()).toEqual(['done']);
      expect(generations).toBe(1);
      expect(voiceCalls).toBe(1);
      expect((await charged()).voice).toBe(VOICE_UNITS);
    });

    it('voices the video it is asked for, not a newer one', async () => {
      const newerVideoId = `${videoId}-newer`;
      await noteAndSave(receipt({ videoId: newerVideoId, characters: 0 }));
      voices.set(newerVideoId, 'browser');
      await turnVoiceOn();

      expect(voices.get(newerVideoId)).toBe('browser');
      expect((await readRef())?.voiceEnabled).toBe(true);
    });
  });
});

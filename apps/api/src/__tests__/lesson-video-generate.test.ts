import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getRefByHash: vi.fn(),
  getRefByVideoId: vi.fn(),
  getRefByRegenerationKey: vi.fn(),
  holdUse: vi.fn(),
  settleUse: vi.fn(),
  saveRef: vi.fn(),
  note: vi.fn(),
  enforceTokenBalance: vi.fn(),
  recordTokens: vi.fn(),
  recordFlat: vi.fn(),
  buildSource: vi.fn(),
  startGeneration: vi.fn(),
  createPlayback: vi.fn()
}));

vi.mock('@cio/db/drizzle', () => ({ db: { transaction: (run: (client: object) => unknown) => run({}) } }));

vi.mock('@cio/db/queries/lesson-video-ref', () => ({
  getLessonVideoRefByHash: mocks.getRefByHash,
  getLessonVideoRefByServiceVideoId: mocks.getRefByVideoId,
  getLessonVideoRefByRegenerationKey: mocks.getRefByRegenerationKey,
  saveLessonVideoRef: mocks.saveRef,
  noteLessonVideoGeneration: mocks.note,
  noteStoredLessonVideos: async () => {},
  listOwedLessonVideoCharges: async () => [],
  lockLessonVideoCharge: async () => mocks.note.mock.results.at(-1)?.value,
  markLessonVideoCharged: async () => {}
}));

vi.mock('@api/services/lesson-video/monthly-limit', () => ({
  holdLessonVideoUse: mocks.holdUse
}));

vi.mock('@cio/core/services/agent/usage', () => ({
  enforceTokenBalance: mocks.enforceTokenBalance,
  recordTokenUsage: mocks.recordTokens,
  recordFlatCostUnits: mocks.recordFlat
}));

vi.mock('@api/services/lesson-video/source', async (importOriginal) => {
  const original = await importOriginal<typeof import('@api/services/lesson-video/source')>();

  return { ...original, buildLessonVideoSource: mocks.buildSource };
});

vi.mock('@api/services/lesson-video/service-client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@api/services/lesson-video/service-client')>();

  return { ...original, startGeneration: mocks.startGeneration, createPlayback: mocks.createPlayback };
});

import { AppError } from '@cio/utils/errors';
import { prepareLessonVideo } from '@api/services/lesson-video/generate';
import { signReceiptPayload } from '@api/services/lesson-video/receipt';

const SERVICE_KEY = 'service-key';
const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const LESSON_ID = '22222222-2222-4222-8222-222222222222';
const COURSE_ID = '33333333-3333-4333-8333-333333333333';
const VIDEO_ID = 'video-1';

function sseResponse(frames: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame));
      controller.close();
    }
  });

  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

function signedReceipt(characters = 1000) {
  const payload = {
    v: 1,
    videoId: VIDEO_ID,
    organizationId: ORGANIZATION_ID,
    lessonId: LESSON_ID,
    generatedAt: '2026-12-19T09:00:00.000Z',
    llm: { provider: 'example', model: 'example-model', promptTokens: 2000, completionTokens: 800 },
    tts: { provider: characters > 0 ? 'example' : null, model: characters > 0 ? 'example-voice' : null, characters }
  };

  return { receipt: payload, signature: signReceiptPayload(payload, SERVICE_KEY) };
}

function prepare(overrides: Partial<Parameters<typeof prepareLessonVideo>[0]> = {}) {
  return prepareLessonVideo({
    organizationId: ORGANIZATION_ID,
    userId: 'user-1',
    courseId: COURSE_ID,
    lessonId: LESSON_ID,
    lessonTitle: 'Photosynthesis',
    courseTitle: 'Biology 101',
    language: 'en',
    theme: 'chalkboard',
    voice: 'cloud',
    force: false,
    viewer: 'team',
    ...overrides
  });
}

async function collect(run: Awaited<ReturnType<typeof prepareLessonVideo>>) {
  if (run.cached) return [run.event];

  const events = [];

  for await (const event of run.events) events.push(event);

  return events;
}

describe('prepareLessonVideo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.LESSON_VIDEO_SERVICE_URL = 'https://video.example.com';
    process.env.LESSON_VIDEO_SERVICE_KEY = SERVICE_KEY;
    process.env.LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS = '1500';
    mocks.buildSource.mockResolvedValue({ text: 'Photosynthesis turns light into sugar.', hash: 'hash-1' });
    mocks.enforceTokenBalance.mockResolvedValue({ remaining: 100_000 });
    mocks.saveRef.mockResolvedValue({ id: 'ref-1', status: 'draft' });
    mocks.getRefByVideoId.mockResolvedValue(null);
    mocks.getRefByRegenerationKey.mockResolvedValue(null);
    mocks.holdUse.mockResolvedValue({
      useId: 'use-1',
      trial: null,
      requireHeld: async () => undefined,
      requireRoomToFinish: async () => undefined,
      settle: mocks.settleUse
    });
    mocks.settleUse.mockResolvedValue(undefined);
    mocks.note.mockImplementation(async (usage: Record<string, unknown>) => ({
      id: 'charge-1',
      chargedAt: null,
      chargedVoiceCharacters: 0,
      ...usage
    }));
    mocks.createPlayback.mockResolvedValue({
      token: 'playback-token',
      playerUrl: 'https://video.example.com/player/v1/player.js',
      expiresAt: '2026-12-19T10:00:00.000Z'
    });
  });

  it('replays a stored video with a fresh token, charges nothing and calls no service', async () => {
    mocks.getRefByHash.mockResolvedValue({
      serviceVideoId: VIDEO_ID,
      status: 'published'
    });

    const run = await prepare();

    expect(run.cached).toBe(true);
    expect(await collect(run)).toEqual([
      {
        event: 'done',
        data: {
          videoId: VIDEO_ID,
          status: 'published',
          cached: true,
          playback: expect.objectContaining({ token: 'playback-token' })
        }
      }
    ]);
    expect(mocks.startGeneration).not.toHaveBeenCalled();
    expect(mocks.enforceTokenBalance).not.toHaveBeenCalled();
    expect(mocks.recordTokens).not.toHaveBeenCalled();
    expect(mocks.recordFlat).not.toHaveBeenCalled();
  });

  it('checks the balance before calling the service, so an out-of-credits org gets a 402', async () => {
    mocks.getRefByHash.mockResolvedValue(null);
    mocks.enforceTokenBalance.mockRejectedValue(new AppError('Token limit reached', 'TOKEN_LIMIT_REACHED', 402));

    await expect(prepare()).rejects.toMatchObject({ statusCode: 402 });
    expect(mocks.startGeneration).not.toHaveBeenCalled();
  });

  it('skips the stored video when force is set and charges the new generation', async () => {
    mocks.getRefByHash.mockResolvedValue({ serviceVideoId: 'old-video', status: 'published' });
    mocks.startGeneration.mockResolvedValue(
      sseResponse([
        'event: op\ndata: {"seq":1,"op":{"kind":"write"}}\n\n',
        'event: done\ndata: {"videoId":"video-1","usageReceipt":' +
          JSON.stringify(signedReceipt()) +
          ',"playback":{"token":"t","playerUrl":"p","expiresAt":"e"}}\n\n'
      ])
    );

    const events = await collect(await prepare({ force: true }));

    expect(mocks.getRefByHash).not.toHaveBeenCalled();
    expect(events.map((event) => event.event)).toEqual(['op', 'done']);
    expect(mocks.saveRef).toHaveBeenCalledWith(
      expect.objectContaining({
        serviceVideoId: VIDEO_ID,
        contentHash: 'hash-1',
        lessonId: LESSON_ID,
        theme: 'chalkboard',
        voiceEnabled: true,
        generatedAt: '2026-12-19T09:00:00.000Z'
      }),
      expect.anything()
    );
    expect(mocks.recordFlat).toHaveBeenCalledWith(ORGANIZATION_ID, 'user-1', COURSE_ID, 1500, 'Video Maker', {});
    expect(events[1].data).toMatchObject({ videoId: VIDEO_ID, status: 'draft', cached: false, metered: true });
  });

  it('makes a new video when the service no longer has the stored one, instead of failing the replay', async () => {
    mocks.getRefByHash.mockResolvedValue({ serviceVideoId: 'gone-video', status: 'published' });
    mocks.createPlayback.mockRejectedValue(new AppError('No video with that id', 'VIDEO_NOT_FOUND', 502));
    mocks.startGeneration.mockResolvedValue(
      sseResponse([
        'event: done\ndata: {"videoId":"video-1","usageReceipt":' +
          JSON.stringify(signedReceipt()) +
          ',"playback":{"token":"t","playerUrl":"p","expiresAt":"e"}}\n\n'
      ])
    );

    const events = await collect(await prepare());

    expect(mocks.startGeneration).toHaveBeenCalledTimes(1);
    expect(events.map((event) => event.event)).toEqual(['done']);
    expect(events[0].data).toMatchObject({ videoId: VIDEO_ID, cached: false });
  });

  it('names one regeneration attempt so the service starts a new video instead of replaying the text', async () => {
    mocks.startGeneration.mockResolvedValue(
      sseResponse([
        'event: done\ndata: {"videoId":"video-2","usageReceipt":' +
          JSON.stringify(signedReceipt()) +
          ',"playback":{"token":"t","playerUrl":"p","expiresAt":"e"}}\n\n'
      ])
    );

    await collect(await prepare({ force: true, regenerationKey: 'regeneration-attempt-1' }));

    expect(mocks.startGeneration.mock.calls[0][3]).toBe('regeneration-attempt-1');
  });

  it('names a first generation by its whole request, so an honest retry reaches the same video', async () => {
    mocks.getRefByHash.mockResolvedValue(null);
    mocks.startGeneration.mockImplementation(async () =>
      sseResponse([
        'event: done\ndata: {"videoId":"video-2","usageReceipt":' +
          JSON.stringify(signedReceipt()) +
          ',"playback":{"token":"t","playerUrl":"p","expiresAt":"e"}}\n\n'
      ])
    );

    await collect(await prepare());
    await collect(await prepare());

    const firstKey = mocks.startGeneration.mock.calls[0][3];
    const retryKey = mocks.startGeneration.mock.calls[1][3];

    expect(firstKey).toMatch(/^[0-9a-f]{64}$/);
    expect(retryKey).toBe(firstKey);
  });

  it('reaches a new key for a new look, instead of a conflict the retry could never clear', async () => {
    mocks.getRefByHash.mockResolvedValue(null);
    mocks.startGeneration.mockImplementation(async () =>
      sseResponse([
        'event: done\ndata: {"videoId":"video-2","usageReceipt":' +
          JSON.stringify(signedReceipt()) +
          ',"playback":{"token":"t","playerUrl":"p","expiresAt":"e"}}\n\n'
      ])
    );

    await collect(await prepare());
    await collect(await prepare({ theme: 'tablet' }));
    await collect(await prepare({ voice: 'browser' }));

    const [chalkboardKey, tabletKey, browserVoiceKey] = mocks.startGeneration.mock.calls.map((call) => call[3]);

    expect(tabletKey).not.toBe(chalkboardKey);
    expect(browserVoiceKey).not.toBe(chalkboardKey);
    expect(browserVoiceKey).not.toBe(tabletKey);
  });

  it('stores the look the service picked when nobody named one', async () => {
    mocks.getRefByHash.mockResolvedValue(null);
    mocks.startGeneration.mockResolvedValue(
      sseResponse([
        'event: done\ndata: {"videoId":"video-2","usageReceipt":' +
          JSON.stringify(signedReceipt()) +
          ',"playback":{"token":"t","playerUrl":"p","expiresAt":"e","theme":"paper"}}\n\n'
      ])
    );

    await collect(await prepare({ theme: undefined }));

    expect(mocks.startGeneration.mock.calls[0][1].theme).toBeUndefined();
    expect(mocks.saveRef).toHaveBeenCalledWith(expect.objectContaining({ theme: 'paper' }), expect.anything());
  });

  it('refuses a regeneration that answers with the video we already hold, instead of replacing it', async () => {
    mocks.getRefByVideoId.mockResolvedValue({ id: 'ref-old', serviceVideoId: VIDEO_ID, status: 'published' });
    mocks.startGeneration.mockResolvedValue(
      sseResponse([
        'event: done\ndata: {"videoId":"video-1","usageReceipt":' +
          JSON.stringify(signedReceipt()) +
          ',"playback":{"token":"t","playerUrl":"p","expiresAt":"e"}}\n\n'
      ])
    );

    await expect(
      collect(await prepare({ force: true, regenerationKey: 'regeneration-attempt-1' }))
    ).rejects.toMatchObject({
      statusCode: 502
    });
    expect(mocks.saveRef).not.toHaveBeenCalled();
    expect(mocks.recordTokens).not.toHaveBeenCalled();
  });

  it('answers a retry of one regeneration with the video that attempt made', async () => {
    mocks.getRefByVideoId.mockResolvedValue({
      id: 'ref-1',
      serviceVideoId: VIDEO_ID,
      regenerationKey: 'regeneration-attempt-1'
    });
    mocks.saveRef.mockResolvedValue({ id: 'ref-1', status: 'published' });
    mocks.startGeneration.mockResolvedValue(
      sseResponse([`event: done\ndata: ${JSON.stringify({ videoId: VIDEO_ID, usageReceipt: signedReceipt() })}\n\n`])
    );

    const events = await collect(await prepare({ force: true, regenerationKey: 'regeneration-attempt-1' }));

    expect(events[0].data).toMatchObject({ videoId: VIDEO_ID, status: 'published' });
  });

  it('does not charge voice when the service reports the browser voice', async () => {
    mocks.getRefByHash.mockResolvedValue(null);
    mocks.startGeneration.mockResolvedValue(
      sseResponse([
        `event: done\r\ndata: ${JSON.stringify({ videoId: VIDEO_ID, usageReceipt: signedReceipt(0) })}\r\n\r\n`
      ])
    );

    const events = await collect(await prepare());

    expect(events).toHaveLength(1);
    expect(mocks.recordTokens).toHaveBeenCalledTimes(1);
    expect(mocks.recordFlat).not.toHaveBeenCalled();
  });

  it('relays CRLF frames split across chunks', async () => {
    mocks.getRefByHash.mockResolvedValue(null);
    mocks.startGeneration.mockResolvedValue(
      sseResponse([
        'event: op\r\ndata: {"seq":1,"op":{"kind":"w',
        'rite"}}\r\n\r\nevent: clip\r\ndata: {"segmentIndex":0,"durationMs":900}\r\n',
        '\r\n',
        `event: done\r\ndata: ${JSON.stringify({ videoId: VIDEO_ID, usageReceipt: signedReceipt(0) })}\r\n\r\n`
      ])
    );

    const events = await collect(await prepare());

    expect(events.map((event) => event.event)).toEqual(['op', 'clip', 'done']);
    expect(events[0].data).toEqual({ seq: 1, op: { kind: 'write' } });
  });

  it('fails with a 501 when the instance has no video service configured', async () => {
    delete process.env.LESSON_VIDEO_SERVICE_URL;

    await expect(prepare()).rejects.toMatchObject({ statusCode: 501, code: 'LESSON_VIDEO_UNAVAILABLE' });
    expect(mocks.buildSource).not.toHaveBeenCalled();
  });

  it('refuses to start without the voice units, before the balance and the service', async () => {
    delete process.env.LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS;
    mocks.getRefByHash.mockResolvedValue(null);

    await expect(prepare()).rejects.toMatchObject({ statusCode: 501, code: 'LESSON_VIDEO_UNAVAILABLE' });
    expect(mocks.enforceTokenBalance).not.toHaveBeenCalled();
    expect(mocks.startGeneration).not.toHaveBeenCalled();
  });

  it('refuses a lesson with no text to explain', async () => {
    mocks.buildSource.mockResolvedValue({ text: '', hash: 'hash-empty' });

    await expect(prepare()).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.startGeneration).not.toHaveBeenCalled();
    expect(mocks.enforceTokenBalance).not.toHaveBeenCalled();
  });
});

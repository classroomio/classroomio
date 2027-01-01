import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  note: vi.fn(),
  lock: vi.fn(),
  mark: vi.fn(),
  recordTokens: vi.fn(),
  recordFlat: vi.fn()
}));

const tx = vi.hoisted(() => ({ isTransaction: true }));

vi.mock('@cio/db/drizzle', () => ({ db: { transaction: (run: (client: typeof tx) => unknown) => run(tx) } }));

vi.mock('@cio/db/queries/lesson-video-ref', () => ({
  noteLessonVideoGeneration: mocks.note,
  listOwedLessonVideoCharges: vi.fn(),
  lockLessonVideoCharge: mocks.lock,
  markLessonVideoCharged: mocks.mark
}));

vi.mock('@cio/core/services/agent/usage', () => ({
  recordTokenUsage: mocks.recordTokens,
  recordFlatCostUnits: mocks.recordFlat
}));

import { chargeLessonVideo, noteLessonVideoReceipt } from '@api/services/lesson-video/billing';
import { canonicalJson, signReceiptPayload } from '@api/services/lesson-video/receipt';

const SERVICE_KEY = 'service-key';
const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const LESSON_ID = '22222222-2222-4222-8222-222222222222';
const COURSE_ID = '33333333-3333-4333-8333-333333333333';
const USER_ID = '44444444-4444-4444-8444-444444444444';
const VIDEO_ID = 'video-1';

function receipt(overrides: {
  tts?: { provider: string | null; model: string | null; characters: number };
  llm?: { provider: string; model: string; promptTokens: number; completionTokens: number };
  organizationId?: string;
  lessonId?: string;
  videoId?: string;
}) {
  const payload = {
    v: 1,
    videoId: overrides.videoId ?? VIDEO_ID,
    organizationId: overrides.organizationId ?? ORGANIZATION_ID,
    lessonId: overrides.lessonId ?? LESSON_ID,
    generatedAt: '2026-12-19T09:00:00.000Z',
    llm: overrides.llm ?? { provider: 'example', model: 'example-model', promptTokens: 2000, completionTokens: 800 },
    tts: overrides.tts ?? { provider: 'example', model: 'example-voice', characters: 1000 }
  };

  return { receipt: payload, signature: signReceiptPayload(payload, SERVICE_KEY) };
}

async function charge(value: unknown) {
  const noted = await noteLessonVideoReceipt({
    organizationId: ORGANIZATION_ID,
    userId: USER_ID,
    courseId: COURSE_ID,
    lessonId: LESSON_ID,
    serviceVideoId: VIDEO_ID,
    serviceKey: SERVICE_KEY,
    receipt: value
  });

  return noted ? chargeLessonVideo(noted.id) : false;
}

describe('lesson video charging', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS', '1500');
    let row: Record<string, unknown> | null = null;
    mocks.note.mockImplementation(async (usage: Record<string, unknown>) => {
      row ??= { id: 'charge-1', chargedAt: null, chargedVoiceCharacters: 0, ...usage };

      return row;
    });
    mocks.lock.mockImplementation(async () => row);
    mocks.mark.mockImplementation(async ({ voiceCharacters }: { voiceCharacters: number }) => {
      row = { ...row, chargedAt: 'now', chargedVoiceCharacters: voiceCharacters };
    });
    mocks.recordTokens.mockResolvedValue(undefined);
    mocks.recordFlat.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('charges model tokens and the characters the service voiced, without naming either', async () => {
    expect(await charge(receipt({}))).toBe(true);
    expect(mocks.recordTokens).toHaveBeenCalledWith(
      ORGANIZATION_ID,
      USER_ID,
      COURSE_ID,
      { promptTokens: 2000, completionTokens: 800, totalTokens: 2800 },
      'Video Maker',
      tx
    );
    expect(mocks.recordFlat).toHaveBeenCalledWith(ORGANIZATION_ID, USER_ID, COURSE_ID, 1500, 'Video Maker', tx);
  });

  it('charges no voice when the video was narrated by the browser voice', async () => {
    expect(await charge(receipt({ tts: { provider: null, model: null, characters: 0 } }))).toBe(true);
    expect(mocks.recordTokens).toHaveBeenCalledTimes(1);
    expect(mocks.recordFlat).not.toHaveBeenCalled();
  });

  it('clamps both token counts and the narration characters before charging', async () => {
    await charge(
      receipt({
        llm: { provider: 'example', model: 'example-model', promptTokens: 900_000, completionTokens: 900_000 },
        tts: { provider: 'example', model: 'example-voice', characters: 9_000_000 }
      })
    );

    expect(mocks.note).toHaveBeenCalledWith(
      expect.objectContaining({ promptTokens: 200_000, completionTokens: 0, voiceCharacters: 24_000 }),
      expect.anything()
    );
  });

  it('notes and charges nothing for a forged, edited or foreign receipt', async () => {
    const genuine = receipt({});
    const refused = [
      { ...genuine, signature: signReceiptPayload({ ...genuine.receipt }, 'wrong-key') },
      { ...genuine, receipt: { ...genuine.receipt, llm: { ...genuine.receipt.llm, promptTokens: 1 } } },
      receipt({ organizationId: '99999999-9999-4999-8999-999999999999' }),
      receipt({ lessonId: '55555555-5555-4555-8555-555555555555' }),
      receipt({ videoId: 'another-video' })
    ];

    for (const value of refused) expect(await charge(value)).toBe(false);
    expect(mocks.note).not.toHaveBeenCalled();
    expect(mocks.recordTokens).not.toHaveBeenCalled();
    expect(mocks.recordFlat).not.toHaveBeenCalled();
  });

  it('charges once when the same receipt arrives twice', async () => {
    await charge(receipt({}));

    expect(await charge(receipt({}))).toBe(false);
    expect(mocks.recordTokens).toHaveBeenCalledTimes(1);
    expect(mocks.recordFlat).toHaveBeenCalledTimes(1);
  });

  it('reports nothing charged when a charge fails', async () => {
    mocks.recordFlat.mockRejectedValue(new Error('credits down'));

    expect(await charge(receipt({}))).toBe(false);
  });

  it.each(['', '0', '-5', 'many'])('charges nothing and says why when the voice units are "%s"', async (units) => {
    vi.stubEnv('LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS', units);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(await charge(receipt({}))).toBe(false);
    expect(mocks.recordTokens).not.toHaveBeenCalled();
    expect(logged.mock.calls.flat().join(' ')).toContain('LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS');
    logged.mockRestore();
  });

  it('signs exactly the receipt body, without a metering field', async () => {
    const value = receipt({});

    expect(Object.keys(value.receipt).sort()).toEqual(
      ['generatedAt', 'lessonId', 'llm', 'organizationId', 'tts', 'v', 'videoId'].sort()
    );
    expect(canonicalJson(value.receipt)).not.toContain('metering');
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  claim: vi.fn(),
  release: vi.fn(),
  recordTokens: vi.fn(),
  recordFlat: vi.fn()
}));

vi.mock('@cio/db/queries/lesson-video-ref', () => ({
  claimLessonVideoRefMetering: mocks.claim,
  releaseLessonVideoRefMetering: mocks.release
}));

vi.mock('@cio/core/services/agent/usage', () => ({
  recordTokenUsage: mocks.recordTokens,
  recordFlatCostUnits: mocks.recordFlat
}));

import { meterLessonVideoGeneration } from '@api/services/lesson-video/billing';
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

function meter(value: unknown) {
  return meterLessonVideoGeneration({
    organizationId: ORGANIZATION_ID,
    userId: USER_ID,
    courseId: COURSE_ID,
    lessonId: LESSON_ID,
    serviceVideoId: VIDEO_ID,
    serviceKey: SERVICE_KEY,
    receipt: value
  });
}

describe('lesson video metering', () => {
  const claimedSignatures = new Set<string>();

  beforeEach(() => {
    vi.clearAllMocks();
    claimedSignatures.clear();
    mocks.claim.mockImplementation(async ({ metering }: { metering: { signature: string } }) => {
      if (claimedSignatures.has(metering.signature)) return null;

      claimedSignatures.add(metering.signature);

      return { id: 'ref-1' };
    });
    mocks.release.mockImplementation(async ({ signature }: { signature: string }) => {
      claimedSignatures.delete(signature);
    });
    mocks.recordTokens.mockResolvedValue(undefined);
    mocks.recordFlat.mockResolvedValue(undefined);
    mocks.release.mockResolvedValue(undefined);
  });

  it('charges model tokens and the characters the service voiced', async () => {
    const outcome = await meter(receipt({}));

    expect(mocks.recordTokens).toHaveBeenCalledWith(
      ORGANIZATION_ID,
      USER_ID,
      COURSE_ID,
      { promptTokens: 2000, completionTokens: 800, totalTokens: 2800 },
      'example-model'
    );
    expect(mocks.recordFlat).toHaveBeenCalledWith(ORGANIZATION_ID, USER_ID, COURSE_ID, 24_000, 'lesson-video-tts');
    expect(outcome).toEqual({ metered: true, tokens: 2800, ttsCharacters: 1000 });
  });

  it('charges no voice when the video was narrated by the browser voice', async () => {
    const outcome = await meter(receipt({ tts: { provider: null, model: null, characters: 0 } }));

    expect(mocks.recordTokens).toHaveBeenCalledTimes(1);
    expect(mocks.recordFlat).not.toHaveBeenCalled();
    expect(outcome).toEqual({ metered: true, tokens: 2800, ttsCharacters: 0 });
  });

  it('clamps both token counts and the narration characters before charging', async () => {
    await meter(
      receipt({
        llm: { provider: 'example', model: 'example-model', promptTokens: 900_000, completionTokens: 900_000 },
        tts: { provider: 'example', model: 'example-voice', characters: 9_000_000 }
      })
    );

    expect(mocks.recordTokens).toHaveBeenCalledWith(
      ORGANIZATION_ID,
      USER_ID,
      COURSE_ID,
      expect.objectContaining({ promptTokens: 200_000, completionTokens: 0, totalTokens: 200_000 }),
      'example-model'
    );
    expect(mocks.recordFlat).toHaveBeenCalledWith(ORGANIZATION_ID, USER_ID, COURSE_ID, 576_000, 'lesson-video-tts');
  });

  it('charges nothing for a forged, edited or foreign receipt', async () => {
    const forged = { ...receipt({}), signature: signReceiptPayload({ ...receipt({}).receipt }, 'wrong-key') };

    expect(await meter(forged)).toEqual({ metered: false, tokens: 0, ttsCharacters: 0 });
    expect(await meter(receipt({ organizationId: '99999999-9999-4999-8999-999999999999' }))).toEqual({
      metered: false,
      tokens: 0,
      ttsCharacters: 0
    });
    expect(await meter(receipt({ lessonId: '55555555-5555-4555-8555-555555555555' }))).toEqual({
      metered: false,
      tokens: 0,
      ttsCharacters: 0
    });
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.recordTokens).not.toHaveBeenCalled();
    expect(mocks.recordFlat).not.toHaveBeenCalled();
  });

  it('charges once when the same receipt arrives twice', async () => {
    await meter(receipt({}));

    expect(await meter(receipt({}))).toEqual({ metered: false, tokens: 0, ttsCharacters: 0 });
    expect(mocks.recordTokens).toHaveBeenCalledTimes(1);
    expect(mocks.recordFlat).toHaveBeenCalledTimes(1);
  });

  it('charges a second generation once, because its receipt is signed separately', async () => {
    await meter(
      receipt({ llm: { provider: 'example', model: 'example-model', promptTokens: 1000, completionTokens: 0 } })
    );
    await meter(
      receipt({ llm: { provider: 'example', model: 'example-model', promptTokens: 2000, completionTokens: 800 } })
    );

    const firstSignature = mocks.claim.mock.calls[0][0].metering.signature;
    const secondSignature = mocks.claim.mock.calls[1][0].metering.signature;

    expect(mocks.recordTokens).toHaveBeenCalledTimes(2);
    expect(firstSignature).not.toBe(secondSignature);
  });

  it('releases the claim so the next read retries when a charge fails', async () => {
    mocks.recordFlat.mockRejectedValue(new Error('credits down'));

    const signature = signReceiptPayload(receipt({}).receipt, SERVICE_KEY);

    expect(await meter(receipt({}))).toEqual({ metered: false, tokens: 0, ttsCharacters: 0 });
    expect(mocks.release).toHaveBeenCalledWith({
      organizationId: ORGANIZATION_ID,
      serviceVideoId: VIDEO_ID,
      signature
    });
  });

  it('signs exactly the receipt body, without a metering field', async () => {
    const value = receipt({});

    expect(Object.keys(value.receipt).sort()).toEqual(
      ['generatedAt', 'lessonId', 'llm', 'organizationId', 'tts', 'v', 'videoId'].sort()
    );
    expect(canonicalJson(value.receipt)).not.toContain('metering');
  });
});

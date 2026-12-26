import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getLatestRef: vi.fn(),
  getLessonBlocks: vi.fn(),
  listUnmetered: vi.fn(),
  claim: vi.fn(),
  release: vi.fn(),
  recordTokens: vi.fn(),
  recordFlat: vi.fn(),
  createPlayback: vi.fn()
}));

vi.mock('@cio/db/queries/lesson-video-ref', () => ({
  getLatestLessonVideoRef: mocks.getLatestRef,
  getLessonVideoRefByServiceVideoId: vi.fn(),
  listUnmeteredLessonVideoRefs: mocks.listUnmetered,
  deleteLessonVideoRef: vi.fn(),
  setLessonVideoRefStatus: vi.fn(),
  lessonVideoRefIsMetered: (ref: { usageReceipt?: { metering?: unknown } } | null) =>
    Boolean(ref?.usageReceipt?.metering),
  claimLessonVideoRefMetering: mocks.claim,
  releaseLessonVideoRefMetering: mocks.release
}));

vi.mock('@cio/core/services/block/block', () => ({
  createLessonBlock: vi.fn(),
  getLessonBlocks: mocks.getLessonBlocks
}));

vi.mock('@cio/core/services/agent/usage', () => ({
  recordTokenUsage: mocks.recordTokens,
  recordFlatCostUnits: mocks.recordFlat
}));

vi.mock('@api/services/lesson-video/service-client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@api/services/lesson-video/service-client')>();

  return {
    ...original,
    createPlayback: mocks.createPlayback,
    publishVideo: vi.fn(),
    unpublishVideo: vi.fn(),
    deleteVideo: vi.fn()
  };
});

import { AppError } from '@cio/utils/errors';

import { getLessonVideoForLesson } from '@api/services/lesson-video/read';
import { signReceiptPayload } from '@api/services/lesson-video/receipt';

const SERVICE_KEY = 'service-key';
const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const LESSON_ID = '22222222-2222-4222-8222-222222222222';
const COURSE_ID = '33333333-3333-4333-8333-333333333333';
const VIDEO_ID = 'video-1';

const payload = {
  v: 1,
  videoId: VIDEO_ID,
  organizationId: ORGANIZATION_ID,
  lessonId: LESSON_ID,
  generatedAt: '2026-12-19T09:00:00.000Z',
  llm: { provider: 'example', model: 'example-model', promptTokens: 2000, completionTokens: 800 },
  tts: { provider: 'example', model: 'example-voice', characters: 1000 }
};

const envelope = { receipt: payload, signature: signReceiptPayload(payload, SERVICE_KEY) };

function ref(usageReceipt: unknown) {
  return {
    id: 'ref-1',
    organizationId: ORGANIZATION_ID,
    courseId: COURSE_ID,
    lessonId: LESSON_ID,
    serviceVideoId: VIDEO_ID,
    contentHash: 'a'.repeat(64),
    language: 'en',
    status: 'published',
    usageReceipt,
    createdAt: '2026-12-19T09:00:00.000Z',
    updatedAt: '2026-12-19T09:00:00.000Z'
  };
}

function read() {
  return getLessonVideoForLesson({
    organizationId: ORGANIZATION_ID,
    courseId: COURSE_ID,
    lessonId: LESSON_ID,
    userId: 'user-1',
    language: 'en',
    viewer: 'team'
  });
}

describe('lesson video read metering retry', () => {
  const claimedSignatures = new Set<string>();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('LESSON_VIDEO_SERVICE_URL', 'https://video.test');
    vi.stubEnv('LESSON_VIDEO_SERVICE_KEY', SERVICE_KEY);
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
    mocks.createPlayback.mockResolvedValue({ url: 'https://video.test/play/1', expiresAt: '2026-12-19T10:00:00.000Z' });
    mocks.getLessonBlocks.mockResolvedValue([]);
  });

  it('reports whether the lesson already holds the video as a block', async () => {
    mocks.getLatestRef.mockResolvedValue(ref(undefined));
    mocks.getLessonBlocks.mockResolvedValue([
      { id: 'block-1', lessonId: LESSON_ID, type: 'lesson_video', data: { language: 'en' } },
      { id: 'block-2', lessonId: LESSON_ID, type: 'note', data: {} }
    ]);

    const video = await read();

    expect(video?.inLesson).toBe(true);
  });

  it('retries an unmetered receipt from the stored envelope and charges it exactly once', async () => {
    mocks.getLatestRef.mockResolvedValue(ref({ receipt: payload, signature: envelope.signature }));
    mocks.listUnmetered.mockResolvedValue([ref({ receipt: payload, signature: envelope.signature })]);
    mocks.recordFlat.mockRejectedValueOnce(new Error('credits unavailable'));

    await read();

    expect(mocks.recordTokens).toHaveBeenCalledTimes(1);
    expect(mocks.release).toHaveBeenCalledWith({
      organizationId: ORGANIZATION_ID,
      serviceVideoId: VIDEO_ID,
      signature: envelope.signature
    });

    mocks.listUnmetered.mockResolvedValue([ref({ receipt: payload, signature: envelope.signature })]);

    await read();

    expect(mocks.recordTokens).toHaveBeenCalledTimes(2);
    expect(mocks.recordFlat.mock.results.filter((result) => result.type === 'return')).toHaveLength(1);
  });

  it('charges nothing again once the pointer holds the metering of its signature', async () => {
    mocks.getLatestRef.mockResolvedValue(
      ref({
        receipt: payload,
        signature: envelope.signature,
        metering: { signature: envelope.signature, tokens: 2800 }
      })
    );

    await read();

    expect(mocks.listUnmetered).not.toHaveBeenCalled();
    expect(mocks.recordTokens).not.toHaveBeenCalled();
  });

  it('answers as if the lesson has no video when the service no longer has the stored one', async () => {
    mocks.getLatestRef.mockResolvedValue(ref(undefined));
    mocks.createPlayback.mockRejectedValue(new AppError('No video with that id', 'VIDEO_NOT_FOUND', 502));

    expect(await read()).toBeNull();
  });

  it('keeps a real outage an error instead of reporting no video', async () => {
    mocks.getLatestRef.mockResolvedValue(ref(undefined));
    mocks.createPlayback.mockRejectedValue(new AppError('Service unreachable', 'LESSON_VIDEO_SERVICE_ERROR', 503));

    await expect(read()).rejects.toMatchObject({ statusCode: 503 });
  });

  it('charges nothing when the stored envelope does not verify', async () => {
    mocks.getLatestRef.mockResolvedValue(ref({ receipt: payload, signature: 'f'.repeat(64) }));
    mocks.listUnmetered.mockResolvedValue([ref({ receipt: payload, signature: 'f'.repeat(64) })]);

    await read();

    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.recordTokens).not.toHaveBeenCalled();
    expect(mocks.recordFlat).not.toHaveBeenCalled();
  });
});

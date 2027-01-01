import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getLatestRef: vi.fn(),
  getLessonBlocks: vi.fn(),
  listOwed: vi.fn(),
  lock: vi.fn(),
  recordTokens: vi.fn(),
  recordFlat: vi.fn(),
  createPlayback: vi.fn()
}));

vi.mock('@cio/db/drizzle', () => ({ db: { transaction: (run: (client: object) => unknown) => run({}) } }));

vi.mock('@cio/db/queries/lesson-video-ref', () => ({
  getLatestLessonVideoRef: mocks.getLatestRef,
  getLessonVideoRefByServiceVideoId: vi.fn(),
  listOwedLessonVideoCharges: mocks.listOwed,
  deleteLessonVideoRef: vi.fn(),
  setLessonVideoRefStatus: vi.fn(),
  lockLessonVideoCharge: mocks.lock,
  markLessonVideoCharged: async () => {}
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

const SERVICE_KEY = 'service-key';
const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const LESSON_ID = '22222222-2222-4222-8222-222222222222';
const COURSE_ID = '33333333-3333-4333-8333-333333333333';
const VIDEO_ID = 'video-1';

const owedCharge = {
  id: 'charge-1',
  organizationId: ORGANIZATION_ID,
  courseId: COURSE_ID,
  userId: 'user-1',
  promptTokens: 2000,
  completionTokens: 800,
  voiceCharacters: 1000,
  chargedVoiceCharacters: 0,
  chargedAt: null
};

const ref = {
  id: 'ref-1',
  organizationId: ORGANIZATION_ID,
  courseId: COURSE_ID,
  lessonId: LESSON_ID,
  ownerId: LESSON_ID,
  serviceVideoId: VIDEO_ID,
  contentHash: 'a'.repeat(64),
  language: 'en',
  status: 'published',
  createdAt: '2026-12-19T09:00:00.000Z',
  updatedAt: '2026-12-19T09:00:00.000Z'
};

function read() {
  return getLessonVideoForLesson({
    organizationId: ORGANIZATION_ID,
    lessonId: LESSON_ID,
    language: 'en',
    viewer: 'team'
  });
}

describe('lesson video read metering retry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('LESSON_VIDEO_SERVICE_URL', 'https://video.test');
    vi.stubEnv('LESSON_VIDEO_SERVICE_KEY', SERVICE_KEY);
    vi.stubEnv('LESSON_VIDEO_TTS_UNITS_PER_1K_CHARS', '1500');

    mocks.lock.mockResolvedValue(owedCharge);
    mocks.listOwed.mockResolvedValue([]);
    mocks.recordTokens.mockResolvedValue(undefined);
    mocks.recordFlat.mockResolvedValue(undefined);
    mocks.createPlayback.mockResolvedValue({ url: 'https://video.test/play/1', expiresAt: '2026-12-19T10:00:00.000Z' });
    mocks.getLessonBlocks.mockResolvedValue([]);
  });

  it('reports whether the lesson already holds the video as a block', async () => {
    mocks.getLatestRef.mockResolvedValue(ref);
    mocks.getLessonBlocks.mockResolvedValue([
      { id: 'block-1', lessonId: LESSON_ID, type: 'lesson_video', data: { language: 'en' } },
      { id: 'block-2', lessonId: LESSON_ID, type: 'note', data: {} }
    ]);

    const video = await read();

    expect(video?.inLesson).toBe(true);
  });

  it('charges what the organization owes, even for a lesson that has no video', async () => {
    mocks.getLatestRef.mockResolvedValue(null);
    mocks.listOwed.mockResolvedValue([{ id: 'charge-1' }]);

    expect(await read()).toBeNull();
    expect(mocks.listOwed).toHaveBeenCalledWith(ORGANIZATION_ID);
    expect(mocks.recordTokens).toHaveBeenCalledTimes(1);
    expect(mocks.recordFlat).toHaveBeenCalledTimes(1);
  });

  it('still answers with the video when charging fails', async () => {
    mocks.getLatestRef.mockResolvedValue(ref);
    mocks.listOwed.mockResolvedValue([{ id: 'charge-1' }]);
    mocks.recordTokens.mockRejectedValue(new Error('credits down'));

    expect((await read())?.videoId).toBe(VIDEO_ID);
  });

  it('charges nothing when nothing is owed', async () => {
    mocks.getLatestRef.mockResolvedValue(ref);

    await read();

    expect(mocks.recordTokens).not.toHaveBeenCalled();
    expect(mocks.recordFlat).not.toHaveBeenCalled();
  });

  it('answers as if the lesson has no video when the service no longer has the stored one', async () => {
    mocks.getLatestRef.mockResolvedValue(ref);
    mocks.createPlayback.mockRejectedValue(new AppError('No video with that id', 'VIDEO_NOT_FOUND', 502));

    expect(await read()).toBeNull();
  });

  it('keeps a real outage an error instead of reporting no video', async () => {
    mocks.getLatestRef.mockResolvedValue(ref);
    mocks.createPlayback.mockRejectedValue(new AppError('Service unreachable', 'LESSON_VIDEO_SERVICE_ERROR', 503));

    await expect(read()).rejects.toMatchObject({ statusCode: 503 });
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getLatestRef: vi.fn(),
  getRefByVideoId: vi.fn(),
  listPublishedRefs: vi.fn(),
  setStatus: vi.fn(),
  getLessonBlocks: vi.fn(),
  createPlayback: vi.fn(),
  publishVideo: vi.fn(),
  unpublishVideo: vi.fn(),
  noteDeletedLessons: vi.fn()
}));

vi.mock('@cio/db/drizzle', () => ({ db: { transaction: (run: (client: object) => unknown) => run({}) } }));

vi.mock('@cio/db/queries/lesson-video-ref', () => ({
  noteDeletedLessonsWithVideos: mocks.noteDeletedLessons,
  takeDeletedLessonsWithVideos: async () => [],
  claimLessonVideoChange: async () => 'claim-1',
  renewLessonVideoChange: async () => 7,
  releaseLessonVideoChange: async () => {},
  getLatestLessonVideoRef: mocks.getLatestRef,
  getLessonVideoRefByServiceVideoId: mocks.getRefByVideoId,
  listLessonVideoRefs: mocks.listPublishedRefs,
  listOwedLessonVideoCharges: vi.fn(async () => []),
  deleteLessonVideoRef: vi.fn(),
  setLessonVideoRefStatus: mocks.setStatus
}));

vi.mock('@cio/core/services/block/block', () => ({
  createLessonBlock: vi.fn(),
  getLessonBlocks: mocks.getLessonBlocks
}));

vi.mock('@cio/core/services/agent/usage', () => ({
  recordTokenUsage: vi.fn(),
  recordFlatCostUnits: vi.fn()
}));

vi.mock('@api/services/lesson-video/service-client', () => ({
  createPlayback: mocks.createPlayback,
  publishVideo: mocks.publishVideo,
  unpublishVideo: mocks.unpublishVideo,
  deleteVideo: vi.fn()
}));

import { removeVideosOfDeletedLessons, startDeletedLessonVideoSweeper } from '@api/services/lesson-video/change';
import { isDeletionWithLessonOn } from '@api/services/lesson-video/config';
import { approveLessonVideo, unapproveLessonVideo } from '@api/services/lesson-video/read';

const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const COURSE_ID = '33333333-3333-4333-8333-333333333333';
const LESSON_ID = '22222222-2222-4222-8222-222222222222';

function ref(videoId: string, status: 'draft' | 'published') {
  return {
    id: `ref-${videoId}`,
    organizationId: ORGANIZATION_ID,
    courseId: COURSE_ID,
    lessonId: LESSON_ID,
    ownerId: LESSON_ID,
    serviceVideoId: videoId,
    contentHash: 'a'.repeat(64),
    language: 'en',
    status,
    theme: 'chalkboard',
    voiceEnabled: true,
    generatedAt: null,
    createdAt: '2026-12-19T09:00:00.000Z',
    updatedAt: '2026-12-19T09:00:00.000Z'
  };
}

describe('lesson video publishing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('LESSON_VIDEO_SERVICE_URL', 'https://video.test');
    vi.stubEnv('LESSON_VIDEO_SERVICE_KEY', 'service-key');

    mocks.createPlayback.mockResolvedValue({ url: 'https://video.test/play/1', expiresAt: '2026-12-19T10:00:00.000Z' });
    mocks.getLessonBlocks.mockResolvedValue([]);
    mocks.listPublishedRefs.mockResolvedValue([]);
    mocks.getRefByVideoId.mockImplementation(() => mocks.getLatestRef());
    mocks.setStatus.mockImplementation(async (input: { status: string }) => ({
      ...ref('video-new', 'draft'),
      ...input
    }));
  });

  it('publishes the newest pointer, which is the draft a regeneration left above the old video', async () => {
    mocks.getLatestRef.mockResolvedValue(ref('video-new', 'draft'));

    const view = await approveLessonVideo({
      organizationId: ORGANIZATION_ID,
      lessonId: LESSON_ID,
      language: 'en',
      viewer: 'team'
    });

    expect(mocks.publishVideo).toHaveBeenCalledWith(expect.anything(), 'video-new', 7);
    expect(mocks.setStatus).toHaveBeenCalledWith(
      {
        organizationId: ORGANIZATION_ID,
        serviceVideoId: 'video-new',
        status: 'published'
      },
      expect.anything()
    );
    expect(view.status).toBe('published');
  });

  it('publishes the video the teacher was looking at, not a newer one made meanwhile', async () => {
    mocks.getLatestRef.mockResolvedValue(ref('video-new', 'draft'));
    mocks.getRefByVideoId.mockResolvedValue(ref('video-seen', 'draft'));

    await approveLessonVideo({
      organizationId: ORGANIZATION_ID,
      lessonId: LESSON_ID,
      language: 'en',
      videoId: 'video-seen',
      viewer: 'team'
    });

    expect(mocks.publishVideo).toHaveBeenCalledTimes(1);
    expect(mocks.publishVideo).toHaveBeenCalledWith(expect.anything(), 'video-seen', 7);
  });

  it('retires the video it replaced, so one lesson keeps one public video', async () => {
    mocks.getLatestRef.mockResolvedValue(ref('video-new', 'draft'));
    mocks.listPublishedRefs.mockResolvedValue([ref('video-old', 'published'), ref('video-new', 'published')]);

    await approveLessonVideo({
      organizationId: ORGANIZATION_ID,
      lessonId: LESSON_ID,
      language: 'en',
      viewer: 'team'
    });

    expect(mocks.publishVideo).toHaveBeenCalledWith(expect.anything(), 'video-new', 7);
    expect(mocks.unpublishVideo).not.toHaveBeenCalled();
    expect(mocks.setStatus).toHaveBeenCalledWith(
      {
        organizationId: ORGANIZATION_ID,
        serviceVideoId: 'video-old',
        status: 'draft'
      },
      expect.anything()
    );
  });

  it('unpublishes on request, so a student loses the block the video was in', async () => {
    mocks.getLatestRef.mockResolvedValue(ref('video-new', 'published'));

    const view = await unapproveLessonVideo({
      organizationId: ORGANIZATION_ID,
      lessonId: LESSON_ID,
      language: 'en',
      viewer: 'team'
    });

    expect(mocks.unpublishVideo).toHaveBeenCalledWith(expect.anything(), 'video-new', 7);
    expect(mocks.setStatus).toHaveBeenCalledWith(
      {
        organizationId: ORGANIZATION_ID,
        serviceVideoId: 'video-new',
        status: 'draft'
      },
      expect.anything()
    );
    expect(view.status).toBe('draft');
    expect(mocks.publishVideo).not.toHaveBeenCalled();
  });
});

describe('deleting videos along with their lessons', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('LESSON_VIDEO_SERVICE_URL', 'https://video.test');
    vi.stubEnv('LESSON_VIDEO_SERVICE_KEY', 'service-key');
    vi.stubEnv('LESSON_VIDEO_DELETE_WITH_LESSON', '');
    vi.stubEnv('RAILWAY_ENVIRONMENT_NAME', '');
  });

  it('is off without the setting, does nothing and says so once', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    startDeletedLessonVideoSweeper();

    expect(await removeVideosOfDeletedLessons()).toBe(0);
    expect(mocks.noteDeletedLessons).not.toHaveBeenCalled();
    expect(log.mock.calls).toEqual([[expect.stringContaining('LESSON_VIDEO_DELETE_WITH_LESSON is off')]]);
    log.mockRestore();
  });

  it.each([
    ['true', '', true],
    ['true', 'production', true],
    ['true', 'staging', false],
    ['true', 'classroomio-pr-1954', false],
    ['false', '', false],
    ['1', '', false]
  ])('with the setting %j in Railway environment %j is %s', (setting, environment, expected) => {
    vi.stubEnv('LESSON_VIDEO_DELETE_WITH_LESSON', setting);
    vi.stubEnv('RAILWAY_ENVIRONMENT_NAME', environment);

    expect(isDeletionWithLessonOn()).toBe(expected);
  });
});

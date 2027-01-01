import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getLatestRef: vi.fn(),
  getOrgIdByCourseId: vi.fn(),
  createLessonBlockOnce: vi.fn(),
  getConfig: vi.fn(),
  createPlayback: vi.fn()
}));

vi.mock('@cio/db/queries/lesson-video-ref', () => ({ getLatestLessonVideoRef: mocks.getLatestRef }));
vi.mock('@cio/db/queries/course', () => ({ getOrgIdByCourseId: mocks.getOrgIdByCourseId }));
vi.mock('@cio/core/services/block/block', () => ({
  createLessonBlockOnce: mocks.createLessonBlockOnce
}));
vi.mock('@api/services/lesson-video/config', () => ({
  getLessonVideoServiceConfig: mocks.getConfig,
  LESSON_VIDEO_LESSON_WAIT_MS: 50
}));
vi.mock('@api/services/lesson-video/service-client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@api/services/lesson-video/service-client')>();

  return { ...original, createPlayback: mocks.createPlayback };
});

import { AppError } from '@cio/utils/errors';
import { attachLessonVideoBlock, enrichLessonVideoBlocks } from '@api/services/lesson-video/blocks';

const COURSE_ID = '11111111-1111-4111-8111-111111111111';
const ORGANIZATION_ID = '22222222-2222-4222-8222-222222222222';
const LESSON_ID = '33333333-3333-4333-8333-333333333333';

const config = { serviceUrl: 'https://video.test', serviceKey: 'key', playerOrigin: 'https://video.test' };

function ref(status: 'draft' | 'published' = 'published') {
  return { serviceVideoId: 'video-1', status, theme: 'tablet', voiceEnabled: false };
}

function block(type: string, data: Record<string, unknown> = { language: 'en' }) {
  return { id: `block-${type}`, lessonId: LESSON_ID, type, data } as never;
}

const playback = { token: 'token-1', playerUrl: 'https://video.test/player/v1/player.js', expiresAt: 'when' };

describe('lesson video block', () => {
  let lessonBlocks: { type: string; data: object }[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrgIdByCourseId.mockResolvedValue(ORGANIZATION_ID);
    mocks.getConfig.mockReturnValue(config);
    mocks.createPlayback.mockResolvedValue(playback);
    mocks.createLessonBlockOnce.mockImplementation(
      async (_lesson: string, _input: object, isSame: (data: object) => boolean) => {
        const existing = lessonBlocks.find(({ type, data }) => type === 'lesson_video' && isSame(data));

        return existing ? { block: existing, created: false } : { block: { id: 'block-1' }, created: true };
      }
    );
    lessonBlocks = [];
  });

  it('adds the published video to the lesson as a block in its language', async () => {
    mocks.getLatestRef.mockResolvedValue(ref());

    await attachLessonVideoBlock({
      courseId: COURSE_ID,
      lessonId: LESSON_ID,
      language: 'fr',
      actorProfileId: 'user-1'
    });

    expect(mocks.createLessonBlockOnce).toHaveBeenCalledWith(
      LESSON_ID,
      { type: 'lesson_video', data: { language: 'fr' } },
      expect.any(Function),
      { actorProfileId: 'user-1' }
    );
  });

  it('adds the video once: asking again returns the block the lesson already has', async () => {
    mocks.getLatestRef.mockResolvedValue(ref());
    lessonBlocks = [block('note', {}), block('lesson_video')];

    const first = await attachLessonVideoBlock({
      courseId: COURSE_ID,
      lessonId: LESSON_ID,
      language: 'en',
      actorProfileId: null
    });

    const second = await attachLessonVideoBlock({
      courseId: COURSE_ID,
      lessonId: LESSON_ID,
      language: 'en',
      actorProfileId: null
    });

    expect(second).toEqual(first);
    expect(first).toMatchObject({ created: false, block: { id: 'block-lesson_video' } });
  });

  it('reports a newly created block when the lesson has none for this language', async () => {
    mocks.getLatestRef.mockResolvedValue(ref());
    lessonBlocks = [block('lesson_video', { language: 'fr' })];

    const attached = await attachLessonVideoBlock({
      courseId: COURSE_ID,
      lessonId: LESSON_ID,
      language: 'en',
      actorProfileId: null
    });

    expect(attached).toMatchObject({ created: true, block: { id: 'block-1' } });
    expect(mocks.createLessonBlockOnce).toHaveBeenCalledTimes(1);
  });

  it('adds a draft video to the lesson, so the team can play it before publishing', async () => {
    mocks.getLatestRef.mockResolvedValue(ref('draft'));

    const attached = await attachLessonVideoBlock({
      courseId: COURSE_ID,
      lessonId: LESSON_ID,
      language: 'en',
      actorProfileId: null
    });

    expect(attached.created).toBe(true);
    expect(mocks.createLessonBlockOnce).toHaveBeenCalledWith(
      LESSON_ID,
      { type: 'lesson_video', data: { language: 'en' } },
      expect.any(Function),
      { actorProfileId: null }
    );
  });

  it('refuses to add a video the lesson does not have', async () => {
    mocks.getLatestRef.mockResolvedValue(null);

    await expect(
      attachLessonVideoBlock({ courseId: COURSE_ID, lessonId: LESSON_ID, language: 'en', actorProfileId: null })
    ).rejects.toBeInstanceOf(AppError);
  });

  it('gives a published lesson-video block a playback token with the look it was saved with', async () => {
    mocks.getLatestRef.mockResolvedValue(ref());

    const [enriched] = await enrichLessonVideoBlocks([block('lesson_video')], {
      courseId: COURSE_ID,
      viewer: 'student'
    });

    expect(mocks.createPlayback).toHaveBeenCalledWith(config, {
      videoId: 'video-1',
      organizationId: ORGANIZATION_ID,
      lessonId: LESSON_ID,
      viewer: 'student',
      theme: 'tablet'
    });
    expect(enriched.data).toMatchObject({ language: 'en', theme: 'tablet', voice: false, playback });
  });

  it('reads the newest published pointer for a student, so a newer draft never displaces the public video', async () => {
    mocks.getLatestRef.mockResolvedValue(ref());

    await enrichLessonVideoBlocks([block('lesson_video')], { courseId: COURSE_ID, viewer: 'student' });

    expect(mocks.getLatestRef).toHaveBeenCalledWith({
      organizationId: ORGANIZATION_ID,
      lessonId: LESSON_ID,
      language: 'en',
      status: 'published'
    });
    expect(mocks.createPlayback).toHaveBeenCalledWith(config, expect.objectContaining({ videoId: 'video-1' }));
  });

  it('lets the team read the newest pointer whatever its status, so a fresh draft is playable', async () => {
    mocks.getLatestRef.mockResolvedValue(ref('draft'));

    await enrichLessonVideoBlocks([block('lesson_video')], { courseId: COURSE_ID, viewer: 'team' });

    expect(mocks.getLatestRef).toHaveBeenCalledWith({
      organizationId: ORGANIZATION_ID,
      lessonId: LESSON_ID,
      language: 'en',
      status: undefined
    });
  });

  it("hides a student's block when the lesson has never published a video", async () => {
    mocks.getLatestRef.mockResolvedValue(null);

    const blocks = await enrichLessonVideoBlocks([block('lesson_video'), block('note', {})], {
      courseId: COURSE_ID,
      viewer: 'student'
    });

    expect(blocks.map((entry) => entry.type)).toEqual(['note']);
    expect(mocks.createPlayback).not.toHaveBeenCalled();
  });

  it("drops a draft video block from a student's lesson instead of leaving an empty slot", async () => {
    mocks.getLatestRef.mockResolvedValue(ref('draft'));

    const blocks = await enrichLessonVideoBlocks([block('lesson_video'), block('note', {})], {
      courseId: COURSE_ID,
      viewer: 'student'
    });

    expect(blocks.map((entry) => entry.type)).toEqual(['note']);
    expect(mocks.createPlayback).not.toHaveBeenCalled();
  });

  it('plays a draft video for the course team, marked with its status', async () => {
    mocks.getLatestRef.mockResolvedValue(ref('draft'));

    const [enriched] = await enrichLessonVideoBlocks([block('lesson_video')], {
      courseId: COURSE_ID,
      viewer: 'team'
    });

    expect(mocks.createPlayback).toHaveBeenCalledWith(config, expect.objectContaining({ viewer: 'team' }));
    expect(enriched.data).toMatchObject({ language: 'en', status: 'draft', playback });
  });

  it("drops a student's block when the service no longer has the video it points at", async () => {
    mocks.getLatestRef.mockResolvedValue(ref());
    mocks.createPlayback.mockRejectedValue(new AppError('No video with that id', 'VIDEO_NOT_FOUND', 502));

    const blocks = await enrichLessonVideoBlocks([block('lesson_video'), block('note', {})], {
      courseId: COURSE_ID,
      viewer: 'student'
    });

    expect(blocks.map((entry) => entry.type)).toEqual(['note']);
  });

  it('says when the video was made, for the card in the editor', async () => {
    mocks.getLatestRef.mockResolvedValue({ ...ref(), createdAt: '2026-12-19T10:00:00.000Z' });

    const [enriched] = await enrichLessonVideoBlocks([block('lesson_video')], { courseId: COURSE_ID, viewer: 'team' });

    expect(enriched.data.createdAt).toBe('2026-12-19T10:00:00.000Z');
  });

  it('keeps the block for the team when the video it points at is gone, so it can be replaced', async () => {
    mocks.getLatestRef.mockResolvedValue(ref());
    mocks.createPlayback.mockRejectedValue(new AppError('No video with that id', 'VIDEO_NOT_FOUND', 502));

    const [enriched] = await enrichLessonVideoBlocks([block('lesson_video')], {
      courseId: COURSE_ID,
      viewer: 'team'
    });

    expect(enriched.data).toEqual({ language: 'en' });
  });

  it('touches nothing when the instance has no video service', async () => {
    mocks.getConfig.mockReturnValue(null);

    const blocks = [block('lesson_video')];

    expect(await enrichLessonVideoBlocks(blocks, { courseId: COURSE_ID, viewer: 'student' })).toEqual(blocks);
  });

  it('leaves other block types alone', async () => {
    const blocks = [block('note', {}), block('video', { link: 'https://youtu.be/abcdefghijk' })];

    expect(await enrichLessonVideoBlocks(blocks, { courseId: COURSE_ID, viewer: 'student' })).toEqual(blocks);
    expect(mocks.getLatestRef).not.toHaveBeenCalled();
  });

  it('keeps the lesson readable when the service cannot issue a token', async () => {
    mocks.getLatestRef.mockResolvedValue(ref());
    mocks.createPlayback.mockRejectedValue(new Error('service down'));

    const [enriched] = await enrichLessonVideoBlocks([block('lesson_video')], {
      courseId: COURSE_ID,
      viewer: 'student'
    });

    expect(enriched.data).toEqual({ language: 'en', videoId: ref().serviceVideoId, status: 'published' });
  });
});

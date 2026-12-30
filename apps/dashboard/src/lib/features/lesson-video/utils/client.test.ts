import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/utils/services/api', () => ({ getRequestBaseUrl: () => 'http://api.test' }));
vi.mock('$lib/utils/store/org', async () => {
  const { writable } = await import('svelte/store');

  return { currentOrg: writable({ id: 'org-1' }) };
});
vi.mock('$lib/utils/functions/translations', () => ({ t: { get: (key: string) => key } }));

import { addLessonVideoStudioVoice, addLessonVideoToLibrary, generateLessonVideo, readLessonVideo } from './client';

const answerWith = (response: Response) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => response)
  );
const turnVoiceOn = () => addLessonVideoStudioVoice('course-1', 'lesson-1', 'es', 'video-1');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a media library video', () => {
  it('is read from its library entry, in the organization on screen', async () => {
    answerWith(Response.json({ success: true, data: {} }));

    await readLessonVideo(null, 'asset-1', 'en');

    expect(fetch).toHaveBeenCalledWith(
      'http://api.test/organization/library-video/asset-1?language=en',
      expect.objectContaining({ headers: expect.objectContaining({ 'cio-org-id': 'org-1' }) })
    );
  });

  it('is made from the lesson video on screen, and says when the library already had it', async () => {
    answerWith(Response.json({ success: true, data: { assetId: 'asset-1', created: false, isPublished: true } }));

    expect(await addLessonVideoToLibrary('course-1', 'lesson-1', 'en', 'video-1')).toEqual({
      ok: true,
      created: false,
      isPublished: true
    });
    expect(fetch).toHaveBeenCalledWith(
      'http://api.test/course/course-1/lesson/lesson-1/explain-video/library?language=en&videoId=video-1',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('explains that a video still getting its pictures has to wait', async () => {
    answerWith(Response.json({ code: 'VIDEO_UNFINISHED' }, { status: 409 }));

    expect(await addLessonVideoToLibrary('course-1', 'lesson-1', 'en')).toMatchObject({
      ok: false,
      error: 'lesson_video.state.unfinished'
    });
  });
});

describe('a video that cannot be read', () => {
  it('still says whether a new one is being made', async () => {
    answerWith(Response.json({ success: false, videoId: 'video-1', languagesBeingMade: ['en'] }, { status: 502 }));

    expect(await readLessonVideo('course-1', 'lesson-1')).toEqual({
      state: 'unavailable',
      error: 'lesson_video.state.unavailable',
      videoId: 'video-1',
      languagesBeingMade: ['en']
    });
  });
});

describe('addLessonVideoStudioVoice', () => {
  it('names the video and returns the token that plays its voice', async () => {
    answerWith(new Response(': waiting\n\nevent: done\ndata: {"playback":{"token":"token-2"}}\n\n'));

    expect(await turnVoiceOn()).toEqual({ ok: true, token: 'token-2' });
    expect(fetch).toHaveBeenCalledWith(
      'http://api.test/course/course-1/lesson/lesson-1/explain-video/voice?language=es&videoId=video-1',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('explains a voice that could not be made', async () => {
    answerWith(new Response('event: error\ndata: {"code":"LESSON_VIDEO_VOICE_FAILED","message":"Failed"}\n\n'));

    expect(await turnVoiceOn()).toMatchObject({ ok: false, error: 'lesson_video.state.voice_failed' });
  });

  it('explains missing credits', async () => {
    answerWith(Response.json({ code: 'TOKEN_LIMIT_REACHED' }, { status: 402 }));

    expect(await turnVoiceOn()).toMatchObject({
      ok: false,
      code: 'TOKEN_LIMIT_REACHED',
      error: 'lesson_video.state.out_of_credits'
    });
  });

  it('says the same when the service cannot be reached', async () => {
    answerWith(Response.json({ code: 'LESSON_VIDEO_SERVICE_ERROR', error: 'Unreachable' }, { status: 503 }));

    expect(await turnVoiceOn()).toMatchObject({ ok: false, error: 'lesson_video.state.voice_failed' });
  });

  it('counts an answer that ends early as a failure', async () => {
    answerWith(new Response(': waiting\n\n'));

    expect(await turnVoiceOn()).toMatchObject({ ok: false, error: 'lesson_video.state.voice_failed' });
  });
});

describe('generateLessonVideo', () => {
  const generate = () => generateLessonVideo('course-1', 'lesson-1', {});

  it('has made a video once its last event arrived', async () => {
    answerWith(new Response('event: op\ndata: {}\n\nevent: done\ndata: {"videoId":"video-1"}\n\n'));

    expect(await generate()).toEqual({ ok: true });
  });

  it('has failed when the stream closes before it', async () => {
    answerWith(new Response(': waiting\n\nevent: op\ndata: {}\n\n'));

    expect(await generate()).toMatchObject({ ok: false, code: 'LESSON_VIDEO_STREAM_ENDED' });
  });

  it('has lost its end, not failed for good, when the connection drops', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const dropped = new ReadableStream({ start: (controller) => controller.error(new TypeError('network error')) });
    answerWith(new Response(dropped));

    expect(await generate()).toMatchObject({ ok: false, code: 'LESSON_VIDEO_STREAM_ENDED' });
  });
});

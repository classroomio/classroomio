import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/utils/services/api', () => ({ getRequestBaseUrl: () => 'http://api.test' }));
vi.mock('$lib/utils/functions/translations', () => ({ t: { get: (key: string) => key } }));

import { addLessonVideoStudioVoice, generateLessonVideo } from './client';

const answerWith = (response: Response) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => response)
  );
const turnVoiceOn = () => addLessonVideoStudioVoice('course-1', 'lesson-1', 'es', 'video-1');

afterEach(() => {
  vi.unstubAllGlobals();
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

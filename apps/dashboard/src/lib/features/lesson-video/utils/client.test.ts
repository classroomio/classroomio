import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/utils/services/api', () => ({ getRequestBaseUrl: () => 'http://api.test' }));
vi.mock('$lib/utils/functions/translations', () => ({ t: { get: (key: string) => key } }));

import { addLessonVideoStudioVoice } from './client';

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

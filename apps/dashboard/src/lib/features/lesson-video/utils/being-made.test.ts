import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ readLessonVideo: vi.fn() }));

vi.mock('./client', () => client);

import { CHECK_AGAIN_MS, checkAgainForGeneration, languagesBeingMade, waitForLessonVideo } from './being-made';
import type { LessonVideoRead } from './client';

const lesson = { courseId: 'course-1', lessonId: 'lesson-1', isStopped: () => false };
const missing = (languages: string[] = []) =>
  ({ state: 'missing', playerOrigin: '', languagesBeingMade: languages }) as LessonVideoRead;
const ready = (videoId: string, languages: string[] = []) =>
  ({ state: 'ready', video: { videoId, languagesBeingMade: languages } }) as LessonVideoRead;
const unavailable = (videoId?: string, languages?: string[]) =>
  ({ state: 'unavailable', error: 'down', videoId, languagesBeingMade: languages }) as LessonVideoRead;

beforeEach(() => {
  vi.useFakeTimers();
  client.readLessonVideo.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('waitForLessonVideo', () => {
  async function waitThrough(firstRead: LessonVideoRead | undefined, ...reads: LessonVideoRead[]) {
    for (const read of reads) client.readLessonVideo.mockResolvedValueOnce(read);
    const ended = waitForLessonVideo({ ...lesson, language: 'en', firstRead });
    await vi.advanceTimersByTimeAsync(reads.length * CHECK_AGAIN_MS);

    return ended;
  }

  it('tells a new video from a failure by the video from before', async () => {
    expect(await waitThrough(undefined, ready('old', ['en']), ready('new'))).toEqual({ isMade: true });
    expect(await waitThrough(undefined, ready('old', ['en']), ready('old'))).toEqual({ isMade: false });
  });

  it('goes by the first read of the caller when the video is finished or failed right after it', async () => {
    expect(await waitThrough(missing(['en']), ready('new'))).toEqual({ isMade: true });
    expect(await waitThrough(missing(['en']), missing())).toEqual({ isMade: false });
  });

  it('knows how it ended also while the video cannot be played', async () => {
    expect(await waitThrough(unavailable('old', ['en']), unavailable('new', []))).toEqual({ isMade: true });
    expect(await waitThrough(unavailable('old', ['en']), unavailable('old', []))).toEqual({ isMade: false });
  });

  it('keeps waiting through reads that never reached the API', async () => {
    expect(await waitThrough(ready('old', ['en']), unavailable(), unavailable(), ready('new'))).toEqual({
      isMade: true
    });
  });
});

describe('checkAgainForGeneration', () => {
  it('asks once more, and finds a video whose request was registered after the first read', async () => {
    client.readLessonVideo.mockResolvedValue(missing(['en']));
    const read = checkAgainForGeneration({ ...lesson, firstRead: missing() });
    expect(client.readLessonVideo).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(CHECK_AGAIN_MS);
    expect(languagesBeingMade((await read)!)).toEqual(['en']);
    expect(client.readLessonVideo).toHaveBeenCalledTimes(1);
  });

  it('does not ask again when one is being made, or without the video service', async () => {
    for (const firstRead of [unavailable('old', ['en']), { state: 'unconfigured' } as const]) {
      expect(await checkAgainForGeneration({ ...lesson, firstRead })).toBe(firstRead);
    }
    expect(client.readLessonVideo).not.toHaveBeenCalled();
  });

  it('asks nothing once the page was left', async () => {
    const read = checkAgainForGeneration({ ...lesson, isStopped: () => true, firstRead: missing() });
    await vi.advanceTimersByTimeAsync(CHECK_AGAIN_MS);

    expect(await read).toBeNull();
    expect(client.readLessonVideo).not.toHaveBeenCalled();
  });
});

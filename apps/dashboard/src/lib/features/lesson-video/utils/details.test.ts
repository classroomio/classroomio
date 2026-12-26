// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const loader = vi.hoisted(() => ({ loadLessonVideoPlayer: vi.fn() }));

vi.mock('./player-loader', () => loader);
vi.mock('./types', () => ({ LESSON_VIDEO_ELEMENT_TAG: 'cio-lesson-video' }));

import { readLessonVideoDetails, readLessonVideoDuration } from './details';

const ORIGIN = 'https://video.test/';

function answerFromPlayer(detail: { phase: string; durationMs: number }) {
  document.querySelector('cio-lesson-video')?.dispatchEvent(new CustomEvent('phasechange', { detail }));
}

describe('lesson video details', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    loader.loadLessonVideoPlayer.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('reads the title and still with the playback token', async () => {
    const request = vi.fn(async () => Response.json({ title: 'Kenya', posterUrl: 'https://video.test/still' }));
    vi.stubGlobal('fetch', request);

    expect(await readLessonVideoDetails(ORIGIN, 'a/b')).toEqual({
      title: 'Kenya',
      posterUrl: 'https://video.test/still'
    });
    expect(request).toHaveBeenCalledWith('https://video.test/v1/play/a%2Fb');
  });

  it('has no details when the video cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));

    expect(await readLessonVideoDetails(ORIGIN, 'token')).toBeNull();
  });

  it('takes the length from a player that has loaded, and removes that player', async () => {
    const reading = readLessonVideoDuration(ORIGIN, 'token');
    await vi.advanceTimersByTimeAsync(0);

    answerFromPlayer({ phase: 'buffering', durationMs: 0 });
    expect(document.querySelector('cio-lesson-video')).not.toBeNull();

    answerFromPlayer({ phase: 'paused', durationMs: 104_296 });

    expect(await reading).toBe(104_296);
    expect(document.querySelector('cio-lesson-video')).toBeNull();
  });

  it('gives up on a player that never loads its video', async () => {
    const reading = readLessonVideoDuration(ORIGIN, 'token');
    await vi.advanceTimersByTimeAsync(15_000);

    expect(await reading).toBeNull();
    expect(document.querySelector('cio-lesson-video')).toBeNull();
  });
});

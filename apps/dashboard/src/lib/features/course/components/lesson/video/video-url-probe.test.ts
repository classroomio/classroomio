import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  findUnplayableVideoLinks,
  probeVideoUrl,
  type ProbeVideoElement,
  type VideoUrlProbeResult
} from './video-url-probe';

class FakeVideoElement extends EventTarget implements ProbeVideoElement {
  preload = '';
  muted = false;
  src = '';
  loadCalls = 0;

  removeAttribute(name: string): void {
    if (name === 'src') this.src = '';
  }

  load(): void {
    this.loadCalls += 1;
  }
}

describe('probeVideoUrl', () => {
  let video: FakeVideoElement;

  beforeEach(() => {
    vi.useFakeTimers();
    video = new FakeVideoElement();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('loads only metadata, muted, from the given URL', () => {
    void probeVideoUrl('https://cdn.example.com/clip.mp4', { createVideoElement: () => video });

    expect(video.src).toBe('https://cdn.example.com/clip.mp4');
    expect(video.preload).toBe('metadata');
    expect(video.muted).toBe(true);
  });

  it('resolves playable when metadata loads', async () => {
    const result = probeVideoUrl('https://cdn.example.com/clip.mp4', { createVideoElement: () => video });
    video.dispatchEvent(new Event('loadedmetadata'));

    await expect(result).resolves.toBe('playable');
  });

  it('resolves unplayable when the browser rejects the source', async () => {
    const result = probeVideoUrl('https://www.loom.com/share/abc', { createVideoElement: () => video });
    video.dispatchEvent(new Event('error'));

    await expect(result).resolves.toBe('unplayable');
  });

  it('resolves unknown when nothing happens before the timeout', async () => {
    const result = probeVideoUrl('https://slow.example.com/clip.mp4', {
      timeoutMs: 5_000,
      createVideoElement: () => video
    });
    vi.advanceTimersByTime(5_000);

    await expect(result).resolves.toBe('unknown');
  });

  it('releases the source and resolves unknown when aborted', async () => {
    const controller = new AbortController();
    const result = probeVideoUrl('https://slow.example.com/clip.mp4', {
      signal: controller.signal,
      createVideoElement: () => video
    });
    controller.abort();
    video.dispatchEvent(new Event('loadedmetadata'));

    await expect(result).resolves.toBe('unknown');
    expect(video.src).toBe('');
    expect(video.loadCalls).toBe(1);
  });

  it('releases the source and ignores events after it settles', async () => {
    const result = probeVideoUrl('https://cdn.example.com/clip.mp4', { createVideoElement: () => video });
    video.dispatchEvent(new Event('loadedmetadata'));
    video.dispatchEvent(new Event('error'));
    vi.advanceTimersByTime(60_000);

    await expect(result).resolves.toBe('playable');
    expect(video.src).toBe('');
    expect(video.loadCalls).toBe(1);
  });
});

describe('findUnplayableVideoLinks', () => {
  it('returns only the links the probe rejects', async () => {
    const results: Record<string, VideoUrlProbeResult> = {
      'https://cdn.example.com/clip.mp4': 'playable',
      'https://www.loom.com/share/abc': 'unplayable',
      'https://slow.example.com/stream': 'unknown'
    };
    const probe = vi.fn(async (url: string) => results[url]);

    const unplayable = await findUnplayableVideoLinks(Object.keys(results), probe);

    expect(unplayable).toEqual(['https://www.loom.com/share/abc']);
  });

  it('never probes YouTube or Vimeo links', async () => {
    const probe = vi.fn(async (): Promise<VideoUrlProbeResult> => 'unplayable');

    const unplayable = await findUnplayableVideoLinks(
      ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://vimeo.com/76979871'],
      probe
    );

    expect(unplayable).toEqual([]);
    expect(probe).not.toHaveBeenCalled();
  });
});

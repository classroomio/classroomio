import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte/svelte5';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LandingHeroVideoPlayer from '@cio/ui/custom/org-landing-page/landing-hero-video.svelte';
import type { LandingHeroVideo } from '@cio/ui/custom/org-landing-page/types';

vi.mock('plyr', () => ({
  default: class {
    elements = { controls: null };
    on() {
      return this;
    }
    off() {
      return this;
    }
    destroy() {}
    pause() {}
  }
}));

const STORED_URL = 'https://cdn.example.com/stored.mp4';

async function playVideo(video: Partial<LandingHeroVideo> = {}): Promise<HTMLVideoElement> {
  const { container } = render(LandingHeroVideoPlayer, {
    props: { video: { type: 'upload', url: STORED_URL, ...video } }
  });
  await fireEvent.click(screen.getByRole('button', { name: 'Play video' }));
  await waitFor(() => expect(container.querySelector('video')?.src).toBeTruthy(), { timeout: 5_000 });

  return container.querySelector('video') as HTMLVideoElement;
}

async function failPlayback(video: HTMLVideoElement): Promise<HTMLElement> {
  await waitFor(() => {
    video.dispatchEvent(new Event('error'));
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  return screen.getByRole('button', { name: 'Reload video' });
}

describe('LandingHeroVideoPlayer reload', () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('fetches a fresh link when the resolved one has expired', async () => {
    const resolveUrl = vi
      .fn()
      .mockResolvedValueOnce('https://cdn.example.com/first.mp4')
      .mockResolvedValueOnce('https://cdn.example.com/second.mp4');
    const video = await playVideo({ resolveUrl });
    expect(video.src).toBe('https://cdn.example.com/first.mp4');

    await fireEvent.click(await failPlayback(video));

    await waitFor(() => expect(video.src).toBe('https://cdn.example.com/second.mp4'));
    expect(resolveUrl).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the message and lets the visitor retry when no fresh link is available', async () => {
    const resolveUrl = vi
      .fn()
      .mockResolvedValueOnce('https://cdn.example.com/first.mp4')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce('https://cdn.example.com/second.mp4');
    const video = await playVideo({ resolveUrl });

    await fireEvent.click(await failPlayback(video));
    await waitFor(() => expect(resolveUrl).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('alert')).toBeTruthy();

    await waitFor(() => expect(screen.getByRole('button', { name: 'Reload video' })).toHaveProperty('disabled', false));
    await fireEvent.click(screen.getByRole('button', { name: 'Reload video' }));

    await waitFor(() => expect(video.src).toBe('https://cdn.example.com/second.mp4'));
  });

  it('reloads the same link when the video has no resolver', async () => {
    const video = await playVideo();

    await fireEvent.click(await failPlayback(video));

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(video.src).toBe(STORED_URL);
  });
});

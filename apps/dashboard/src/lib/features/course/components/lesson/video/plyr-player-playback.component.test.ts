import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte/svelte5';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PlyrPlayer from '@cio/ui/custom/media-player/players/plyr-player.svelte';
import { setVideoPlaybackErrorReporter } from '@cio/ui/custom/media-player/playback-error-reporter';
import type { MediaPlayerOptions } from '@cio/ui/custom/media-player';

const { instances } = vi.hoisted(() => ({
  instances: [] as FakePlyr[]
}));

interface FakePlyr {
  listeners: Map<string, Set<(...args: unknown[]) => void>>;
  emit(event: string, ...args: unknown[]): void;
}

vi.mock('plyr', () => {
  class MockPlyr implements FakePlyr {
    listeners = new Map<string, Set<(...args: unknown[]) => void>>();
    elements = { controls: null };
    isEmbed = false;
    playing = false;
    poster = '';

    constructor() {
      instances.push(this);
    }

    on(event: string, handler: (...args: unknown[]) => void) {
      const handlers = this.listeners.get(event) ?? new Set();
      handlers.add(handler);
      this.listeners.set(event, handlers);
      return this;
    }

    off(event: string, handler: (...args: unknown[]) => void) {
      this.listeners.get(event)?.delete(handler);
      return this;
    }

    emit(event: string, ...args: unknown[]) {
      for (const handler of this.listeners.get(event) ?? []) handler(...args);
    }

    destroy() {}
    pause() {}
  }

  return { default: MockPlyr };
});

const OPTIONS: MediaPlayerOptions = {
  playbackErrorLabel: 'Loading this video failed.',
  playbackReloadLabel: 'Reload video'
};

const SOURCE_URL = 'https://cdn.example.com/clip.mp4';

function renderPlayer(options: MediaPlayerOptions = OPTIONS) {
  return render(PlyrPlayer, {
    props: { src: SOURCE_URL, sourceType: 'upload', options }
  });
}

async function waitForPlyr(): Promise<FakePlyr> {
  await waitFor(() => expect(instances).toHaveLength(1));

  return instances[0];
}

async function failPlayback(player: FakePlyr, video: HTMLVideoElement): Promise<void> {
  video.dispatchEvent(new Event('error'));
  player.emit('error', { stopPropagation: vi.fn() });
  await tick();
}

describe('PlyrPlayer playback failure recovery', () => {
  let reporter: ReturnType<typeof vi.fn>;
  let loadSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    instances.length = 0;
    reporter = vi.fn();
    setVideoPlaybackErrorReporter(reporter);
    loadSpy = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  });

  afterEach(() => {
    setVideoPlaybackErrorReporter(null);
    vi.restoreAllMocks();
    cleanup();
  });

  it('reloads the current source without onPlaybackReload and reports each failed load once', async () => {
    const { container } = renderPlayer();
    const player = await waitForPlyr();
    const video = container.querySelector('video') as HTMLVideoElement;
    await waitFor(() => expect(loadSpy).toHaveBeenCalled());
    loadSpy.mockClear();

    await failPlayback(player, video);
    expect(reporter).toHaveBeenCalledTimes(1);

    await failPlayback(player, video);
    expect(reporter).toHaveBeenCalledTimes(1);

    await fireEvent.click(screen.getByRole('button', { name: 'Reload video' }));

    await waitFor(() => expect(loadSpy).toHaveBeenCalledTimes(1));
    expect(video.src).toBe(SOURCE_URL);
    expect(screen.queryByRole('alert')).toBeNull();

    await failPlayback(player, video);
    expect(reporter).toHaveBeenCalledTimes(2);
  });

  it('keeps the failure overlay when onPlaybackReload refuses the reload', async () => {
    const onPlaybackReload = vi.fn(async () => false);
    const { container } = renderPlayer({ ...OPTIONS, onPlaybackReload });
    const player = await waitForPlyr();
    const video = container.querySelector('video') as HTMLVideoElement;
    await waitFor(() => expect(loadSpy).toHaveBeenCalled());
    loadSpy.mockClear();

    await failPlayback(player, video);
    await fireEvent.click(screen.getByRole('button', { name: 'Reload video' }));

    await waitFor(() => expect(onPlaybackReload).toHaveBeenCalledTimes(1));
    expect(loadSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Reload video' })).toHaveProperty('disabled', false));
  });

  it('keeps the failure overlay and allows retrying when onPlaybackReload rejects', async () => {
    const onPlaybackReload = vi.fn().mockRejectedValueOnce(new Error('refresh failed')).mockResolvedValueOnce(true);
    const { container } = renderPlayer({ ...OPTIONS, onPlaybackReload });
    const player = await waitForPlyr();
    const video = container.querySelector('video') as HTMLVideoElement;
    await waitFor(() => expect(loadSpy).toHaveBeenCalled());
    loadSpy.mockClear();

    await failPlayback(player, video);
    await fireEvent.click(screen.getByRole('button', { name: 'Reload video' }));

    await waitFor(() => expect(onPlaybackReload).toHaveBeenCalledTimes(1));
    expect(loadSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: 'Reload video' }));

    await waitFor(() => expect(onPlaybackReload).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(loadSpy).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

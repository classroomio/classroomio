import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../utils/types', () => ({ LESSON_VIDEO_ELEMENT_TAG: 'cio-lesson-video' }));

import { loadLessonVideoPlayer } from './player-loader';

type FakeScript = { type: string; src: string; async: boolean; onload?: () => void; onerror?: () => void };

describe('lesson video player loader', () => {
  const scripts: FakeScript[] = [];

  function installGlobals() {
    vi.stubGlobal('window', { customElements: { get: () => undefined } });
    vi.stubGlobal('document', {
      createElement: () => {
        const script: FakeScript = { type: '', src: '', async: false };

        scripts.push(script);

        return script;
      },
      head: { append: () => {} }
    });
  }

  afterEach(() => {
    scripts.length = 0;
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('loads the service bundle as a module, so the element can be defined', async () => {
    installGlobals();
    const { loadLessonVideoPlayer: load } = await import('./player-loader');

    const pending = load('https://video.example.com/');

    expect(scripts).toHaveLength(1);
    expect(scripts[0]!.type).toBe('module');
    expect(scripts[0]!.src).toBe('https://video.example.com/player/v1/player.js');

    scripts[0]!.onload?.();

    await expect(pending).resolves.toBeUndefined();
  });

  it('injects the bundle once per origin', async () => {
    installGlobals();
    const { loadLessonVideoPlayer: load } = await import('./player-loader');

    const first = load('https://video.example.com');
    const second = load('https://video.example.com/');

    expect(scripts).toHaveLength(1);
    expect(second).toBe(first);
  });

  it('resolves without a script when the element is already defined', async () => {
    vi.stubGlobal('window', { customElements: { get: () => function Player() {} } });
    vi.stubGlobal('document', { createElement: () => ({}), head: { append: () => {} } });

    await expect(loadLessonVideoPlayer('https://video.example.com')).resolves.toBeUndefined();
    expect(scripts).toHaveLength(0);
  });
});

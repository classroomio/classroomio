import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../utils/types', () => ({
  LESSON_VIDEO_ELEMENT_TAG: 'cio-lesson-video',
  LESSON_VIDEO_STUDIO_ELEMENT_TAG: 'cio-lesson-video-studio'
}));

import { loadLessonVideoPlayer, studioShowsHostSettings, studioShowsMaking } from './player-loader';

type FakeScript = { type: string; src: string; async: boolean; onload?: () => void; onerror?: () => void };

describe('lesson video player loader', () => {
  const scripts: FakeScript[] = [];
  let isDefined = false;

  function installGlobals() {
    vi.stubGlobal('window', { customElements: { get: () => (isDefined ? function Player() {} : undefined) } });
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
    isDefined = false;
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

    isDefined = true;
    scripts[0]!.onload?.();

    await expect(pending).resolves.toBeUndefined();
  });

  it('fails, and can be tried again, when the bundle loads without defining the element', async () => {
    installGlobals();
    const { loadLessonVideoPlayer: load } = await import('./player-loader');
    const pending = load('https://video.example.com');
    scripts[0]!.onload?.();

    await expect(pending).rejects.toThrow('Failed to load');

    void load('https://video.example.com');

    expect(scripts).toHaveLength(2);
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

describe('what the loaded studio shows by itself', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['a new one', { observedAttributes: ['token', 'host-settings', 'making'] }, [true, true]],
    ['one from before the empty studio', { observedAttributes: ['token', 'host-settings'] }, [true, false]],
    ['an old one', { observedAttributes: ['token'] }, [false, false]],
    ['none', undefined, [false, false]]
  ])('is read from the attributes of %s', (_case, element, expected) => {
    vi.stubGlobal('window', { customElements: { get: () => element } });

    expect([studioShowsHostSettings(), studioShowsMaking()]).toEqual(expected);
  });
});

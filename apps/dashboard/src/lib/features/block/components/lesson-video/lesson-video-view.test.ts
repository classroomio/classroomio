// @vitest-environment jsdom
import { tick } from 'svelte';
import { render } from '@testing-library/svelte/svelte5';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$features/lesson-video/utils/player-loader', () => ({
  loadLessonVideoPlayer: vi.fn(async () => undefined)
}));

vi.mock('$features/lesson-video/utils/types', () => ({
  LESSON_VIDEO_ELEMENT_TAG: 'cio-lesson-video'
}));

vi.mock('$features/lesson-video/components/dig-deeper/dig-deeper.svelte', () => ({ default: () => ({}) }));

vi.mock('$lib/utils/constants/ai', () => ({ IS_AI_ENABLED: true }));

vi.mock('../../utils/block-host', () => ({ findBlockViewHost: () => null }));

vi.mock('$lib/utils/functions/translations', () => {
  const translate = (key: string) => key;

  return {
    t: Object.assign(translate, {
      get: translate,
      subscribe: (run: (value: typeof translate) => void) => {
        run(translate);

        return () => {};
      }
    })
  };
});

import { loadLessonVideoPlayer } from '$features/lesson-video/utils/player-loader';
import LessonVideoView from './lesson-video-view.svelte';

const playback = { token: 'token-1', playerUrl: 'http://127.0.0.1:4100/player.js', expiresAt: 'later' };

function block(token = 'token-1') {
  return {
    id: 'block-1',
    type: 'lesson_video',
    data: {
      language: 'en',
      playerOrigin: 'http://127.0.0.1:4100',
      theme: 'chalkboard',
      voice: true,
      status: 'draft',
      playback: { ...playback, token }
    }
  };
}

async function settle() {
  for (let round = 0; round < 5; round += 1) {
    await tick();
    await Promise.resolve();
  }
}

describe('lesson video block view', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('keeps the player it mounted when the lesson re-renders the block with the same video', async () => {
    const view = render(LessonVideoView, { props: { block: block() as never } });
    await settle();

    const mounted = view.container.querySelector('cio-lesson-video');
    expect(mounted).not.toBeNull();

    await view.rerender({ block: block() as never });
    await settle();

    expect(view.container.querySelector('cio-lesson-video')).toBe(mounted);
  });

  it('says that a published video could not load, and not that it is unpublished', () => {
    const shown = block();
    const view = render(LessonVideoView, {
      props: { block: { ...shown, data: { language: 'en', status: 'published' } } as never }
    });

    expect(view.container.textContent).toContain('lesson_video.state.player_failed');
    expect(view.container.textContent).not.toContain('lesson_video.block.unpublished');
  });

  it('drops its error once a later try loads the player', async () => {
    vi.mocked(loadLessonVideoPlayer).mockRejectedValueOnce(new Error('offline'));
    const view = render(LessonVideoView, { props: { block: block() as never } });
    await settle();
    expect(view.container.textContent).toContain('lesson_video.state.player_failed');

    await view.rerender({ block: block('token-2') as never });
    await settle();

    expect(view.container.querySelector('cio-lesson-video')).not.toBeNull();
    expect(view.container.textContent).not.toContain('lesson_video.state.player_failed');
  });

  it('hands a new playback token to the element it already has', async () => {
    const view = render(LessonVideoView, { props: { block: block() as never } });
    await settle();

    const mounted = view.container.querySelector('cio-lesson-video');

    await view.rerender({ block: block('token-2') as never });
    await settle();

    expect(view.container.querySelector('cio-lesson-video')).toBe(mounted);
    expect(mounted?.getAttribute('token')).toBe('token-2');
  });
});

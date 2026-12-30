// @vitest-environment jsdom
import { render, waitFor } from '@testing-library/svelte/svelte5';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const digDeeper = vi.hoisted(() => ({ isEnabled: false, show: vi.fn() }));

vi.mock('@cio/utils/constants/lesson-video', () => ({
  get IS_DIG_DEEPER_ENABLED() {
    return digDeeper.isEnabled;
  }
}));

vi.mock('$lib/utils/constants/ai', () => ({ IS_AI_ENABLED: true }));

vi.mock('$features/lesson-video/components/dig-deeper/dig-deeper.svelte', () => ({ default: digDeeper.show }));

vi.mock('$features/lesson-video/utils/player-loader', () => ({
  loadLessonVideoPlayer: vi.fn(async () => undefined)
}));

vi.mock('$features/lesson-video/utils/types', () => ({ LESSON_VIDEO_ELEMENT_TAG: 'cio-lesson-video' }));

vi.mock('../../utils/block-host', () => ({
  findBlockViewHost: () => ({ lesson: { courseId: 'course-1', lessonId: 'lesson-1', hasComments: true } })
}));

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

import LessonVideoView from './lesson-video-view.svelte';

const block = {
  id: 'block-1',
  type: 'lesson_video',
  data: {
    language: 'en',
    playerOrigin: 'http://127.0.0.1:4100',
    theme: 'chalkboard',
    voice: true,
    status: 'published',
    playback: { token: 'token-1', playerUrl: 'http://127.0.0.1:4100/player.js', expiresAt: 'later' }
  }
};

async function renderPlayer() {
  const view = render(LessonVideoView, { props: { block: block as never } });
  await waitFor(() => expect(view.container.querySelector('cio-lesson-video')).not.toBeNull());
}

describe('Dig deeper under a lesson video', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    digDeeper.show.mockClear();
  });

  it('is not there while the switch is off, and the video still plays', async () => {
    digDeeper.isEnabled = false;
    await renderPlayer();

    expect(digDeeper.show).not.toHaveBeenCalled();
  });

  it('is there while the switch is on', async () => {
    digDeeper.isEnabled = true;
    await renderPlayer();

    await waitFor(() => expect(digDeeper.show).toHaveBeenCalled());
  });
});

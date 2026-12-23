// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte/svelte5';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({
  readLessonVideo: vi.fn(),
  generateLessonVideo: vi.fn(),
  fetchLessonVideoEditToken: vi.fn(async () => null),
  attachLessonVideoToLesson: vi.fn(),
  saveLessonVideoSettings: vi.fn(),
  setLessonVideoPublished: vi.fn()
}));

const passthrough = vi.hoisted(
  () => (anchor: unknown, props: { children?: (anchor: unknown) => void }) => props.children?.(anchor)
);

vi.mock('@cio/ui/base/dialog', () => ({
  Root: passthrough,
  Content: passthrough,
  Header: passthrough,
  Title: passthrough,
  Description: passthrough,
  Footer: passthrough
}));
vi.mock('@cio/ui/base/select', () => ({
  Root: passthrough,
  Trigger: passthrough,
  Content: passthrough,
  Item: passthrough
}));
vi.mock('@cio/ui/base/switch', () => ({ Switch: passthrough }));
vi.mock('../utils/client', () => client);
vi.mock('../utils/player-loader', () => ({ loadLessonVideoPlayer: vi.fn(async () => undefined) }));
vi.mock('../utils/in-flight', () => ({ watchRequestsInFlight: vi.fn(() => () => undefined) }));
vi.mock('$lib/utils/services/api', () => ({ classroomio: {} }));
vi.mock('$lib/utils/store/limit-reached', () => ({ openLimitReachedPrompt: vi.fn() }));
vi.mock('$features/ui/snackbar/store', () => ({
  snackbar: { error: vi.fn(), success: vi.fn() },
  snackbarMovesToBottom: { set: vi.fn() }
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

import LessonVideoStudio from './lesson-video-studio.svelte';

const publishedVideo = {
  state: 'ready',
  video: {
    playerOrigin: 'http://127.0.0.1:4100',
    status: 'published',
    theme: 'sketch',
    voice: true,
    inLesson: true,
    playback: { token: 'token-1' }
  }
};

function renderStudio() {
  const onVideoChange = vi.fn();
  const { component } = render(LessonVideoStudio, {
    props: { courseId: 'course-1', lessonId: 'lesson-1', onVideoChange }
  });

  return { studio: component, onVideoChange };
}

describe('lesson video studio opened from a block', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.clearAllMocks();
    client.readLessonVideo.mockResolvedValue(publishedVideo);
    client.generateLessonVideo.mockResolvedValue({ ok: true });
  });

  it("opens on the block's language without making a video", async () => {
    const { studio } = renderStudio();

    studio.openVideo('es');

    await waitFor(() => expect(document.querySelector('cio-lesson-video-studio')).not.toBeNull());
    expect(client.readLessonVideo).toHaveBeenCalledWith('course-1', 'lesson-1', 'es');
    expect(document.querySelector('cio-lesson-video-studio')?.getAttribute('token')).toBe('token-1');
    expect(client.generateLessonVideo).not.toHaveBeenCalled();
  });

  it('asks before regenerating, and cancelling leaves the studio closed', async () => {
    const { studio } = renderStudio();

    studio.askToRegenerate('es');
    await fireEvent.click(await screen.findByText('lesson_video.action.cancel'));

    expect(client.readLessonVideo).not.toHaveBeenCalled();
    expect(client.generateLessonVideo).not.toHaveBeenCalled();
  });

  it("makes one new video in the block's language and look once confirmed", async () => {
    const { studio } = renderStudio();

    studio.askToRegenerate('es');
    await fireEvent.click(await screen.findByText('lesson_video.regenerate.confirm'));

    await waitFor(() => expect(client.generateLessonVideo).toHaveBeenCalledTimes(1));
    expect(client.generateLessonVideo).toHaveBeenCalledWith(
      'course-1',
      'lesson-1',
      expect.objectContaining({ language: 'es', theme: 'sketch', force: true })
    );
  });

  it('publishes from the block without opening, and tells the lesson', async () => {
    client.setLessonVideoPublished.mockResolvedValue({ ok: true, status: 'published', token: 'token-2' });
    const { studio, onVideoChange } = renderStudio();

    await studio.changePublished('es', 'approve');

    expect(client.setLessonVideoPublished).toHaveBeenCalledWith('course-1', 'lesson-1', 'approve', 'es');
    expect(onVideoChange).toHaveBeenCalledTimes(1);
    expect(client.readLessonVideo).not.toHaveBeenCalled();
  });

  it('tells the lesson to read the video again when it closes', async () => {
    const { studio, onVideoChange } = renderStudio();

    studio.openVideo('en');
    await waitFor(() => expect(document.querySelector('cio-lesson-video-studio')).not.toBeNull());
    expect(onVideoChange).not.toHaveBeenCalled();

    await fireEvent.click(screen.getByLabelText('lesson_video.action.close'));

    expect(onVideoChange).toHaveBeenCalledTimes(1);
  });
});

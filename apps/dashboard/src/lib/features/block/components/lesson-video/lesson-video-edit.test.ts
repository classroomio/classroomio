// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/svelte/svelte5';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const menu = vi.hoisted(() => {
  type Render = (anchor: unknown) => void;
  const actions: (() => void)[] = [];
  const passthrough = (anchor: unknown, props: { children?: Render }) => props.children?.(anchor);
  const item = (anchor: unknown, props: { children?: Render; onclick: () => void }) => {
    actions.push(props.onclick);
    props.children?.(anchor);
  };

  const trigger = (anchor: unknown, props: { child: (anchor: unknown, given: () => object) => void }) =>
    props.child(anchor, () => ({ props: {} }));

  return { actions, passthrough, trigger, item };
});

vi.mock('@cio/ui/base/dropdown-menu', () => ({
  Root: menu.passthrough,
  Trigger: menu.trigger,
  Content: menu.passthrough,
  Item: menu.item
}));
vi.mock('$features/lesson-video/utils/player-loader', () => ({
  loadLessonVideoPlayer: vi.fn(async () => undefined)
}));
vi.mock('$features/lesson-video/utils/types', () => ({ LESSON_VIDEO_ELEMENT_TAG: 'cio-lesson-video' }));
vi.mock('$features/lesson-video/components/dig-deeper/dig-deeper.svelte', () => ({ default: () => ({}) }));
vi.mock('$lib/utils/constants/ai', () => ({ IS_AI_ENABLED: true }));
vi.mock('../../utils/block-host', () => ({ findBlockViewHost: () => null }));
vi.mock('$features/course/api', () => ({
  courseApi: { course: { title: 'A Short History' } },
  lessonApi: { lesson: { title: 'Kenya lesson' } }
}));
vi.mock('$features/course/components/lesson/video/video-card-utils', () => ({
  formatVideoCreatedAt: () => 'Dec 19, 2026',
  formatVideoDuration: (seconds: number) => `${seconds}s`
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

import LessonVideoEdit from './lesson-video-edit.svelte';

const studio = { openVideo: vi.fn(), askToRegenerate: vi.fn(), changePublished: vi.fn(async () => undefined) };

const playback = {
  token: 'token-1',
  title: 'Kenya',
  posterUrl: 'https://video.test/still?theme=tablet&sig=a%2Bb',
  durationMs: 104_296
};

function block(status?: 'draft' | 'published', answer: object = playback) {
  const video = {
    videoId: 'video-1',
    playerOrigin: 'https://video.test',
    status,
    createdAt: '2026-12-19',
    playback: answer
  };

  return { id: 'block-1', type: 'lesson_video', data: { language: 'es', ...(status ? video : {}) } } as never;
}

function renderCard(status?: 'draft' | 'published', lessonVideoStudio: typeof studio | undefined = studio) {
  return render(LessonVideoEdit, { props: { block: block(status), index: 0, lessonVideoStudio } as never });
}

describe('lesson video block in the editor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    menu.actions.length = 0;
  });

  afterEach(cleanup);

  it('shows the video as a card with its still, length and draft state', () => {
    const view = renderCard('draft');

    expect(view.container.querySelector('img')?.getAttribute('src')).toBe(playback.posterUrl);
    expect(view.container.textContent).toContain('Kenya');
    expect(view.container.querySelector('[data-slot="badge"]')?.textContent?.trim()).toBe('lesson_video.button.label');
    expect(view.container.textContent).toContain('104s');
    expect(view.container.textContent).toContain('lesson_video.block.made_from_lesson · Dec 19, 2026');
    expect(view.container.textContent).toContain('lesson_video.badge.draft');
  });

  it("opens the studio on the block's own language", async () => {
    const view = renderCard('published');

    await fireEvent.click(view.getByRole('button', { name: 'lesson_video.action.edit' }));

    expect(studio.openVideo).toHaveBeenCalledWith('es', 'video-1');
    expect(view.container.textContent).not.toContain('lesson_video.badge.draft');
  });

  it('has one named button for its menu', () => {
    const view = renderCard('draft');
    const name = 'course.navItem.lessons.materials.tabs.video.simple_card.menu_aria';

    expect(view.getAllByRole('button', { name })).toHaveLength(1);
    expect(view.container.querySelector('button button')).toBeNull();
  });

  it('offers publish for a draft and unpublish for a published video', () => {
    const draft = renderCard('draft');
    expect(draft.container.textContent).toContain('lesson_video.action.publish');
    menu.actions.forEach((run) => run());

    expect(studio.openVideo).toHaveBeenCalledWith('es', 'video-1');
    expect(studio.askToRegenerate).toHaveBeenCalledWith('es', 'video-1');
    expect(studio.changePublished).toHaveBeenCalledWith('es', 'approve', 'video-1');
    cleanup();
    menu.actions.length = 0;

    const published = renderCard('published');
    expect(published.container.textContent).toContain('lesson_video.action.unpublish');
    menu.actions.at(-1)?.();

    expect(studio.changePublished).toHaveBeenLastCalledWith('es', 'unpublish', 'video-1');
  });

  it('keeps the player, without controls, where lesson videos cannot be changed', async () => {
    const view = render(LessonVideoEdit, { props: { block: block('draft'), index: 0 } as never });

    await vi.waitFor(() => expect(view.container.querySelector('cio-lesson-video')).not.toBeNull());
    expect(view.queryAllByRole('button')).toHaveLength(0);
  });

  it.each([
    ['absent', { token: 'token-1' }],
    ['null', { token: 'token-1', title: null, posterUrl: null, durationMs: null }]
  ])('falls back to the lesson title without a still or length when they are %s', (_, answer) => {
    const view = render(LessonVideoEdit, {
      props: { block: block('draft', answer), index: 0, lessonVideoStudio: studio } as never
    });

    expect(view.container.querySelector('img')).toBeNull();
    expect(view.container.textContent).toContain('Kenya lesson');
    expect(view.container.textContent).not.toMatch(/\d+s/);
  });

  it('follows the video when the lesson reads it again', async () => {
    const view = renderCard('draft');

    await view.rerender({
      block: block('draft', { ...playback, title: 'Kenya, revised', durationMs: 90_000 })
    } as never);

    expect(view.container.textContent).toContain('Kenya, revised');
    expect(view.container.textContent).toContain('90s');
  });
});

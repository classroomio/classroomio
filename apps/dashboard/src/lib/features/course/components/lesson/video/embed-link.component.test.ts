import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte/svelte5';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { addExternalVideosToLesson } = vi.hoisted(() => ({ addExternalVideosToLesson: vi.fn() }));

vi.mock('./video-card-utils', () => ({ addExternalVideosToLesson }));
vi.mock('./added-video-list.svelte', () => ({ default: () => {} }));
vi.mock('$features/course/components/lesson/store', async () => {
  const { writable } = await import('svelte/store');

  return { lessonVideoUpload: writable({ isModalOpen: true, uploadProgress: 0 }) };
});
vi.mock('$lib/utils/functions/translations', async () => {
  const { readable } = await import('svelte/store');

  return { t: readable((key: string) => key) };
});

import { lessonVideoUpload } from '$features/course/components/lesson/store';
import EmbedLink from './embed-link.svelte';

const VIDEO_URL = 'https://cdn.example.com/clip.mp4';

describe('EmbedLink', () => {
  let probeElements: HTMLVideoElement[];

  beforeEach(() => {
    probeElements = [];
    addExternalVideosToLesson.mockReset().mockResolvedValue(1);
    lessonVideoUpload.update((state) => ({ ...state, isModalOpen: true, uploadProgress: 0 }));
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});

    const createElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string, options?: ElementCreationOptions) => {
      const element = createElement(tagName, options);
      if (element instanceof HTMLVideoElement) probeElements.push(element);

      return element;
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  async function submitLink() {
    const onAdded = vi.fn();
    const view = render(EmbedLink, { props: { lessonId: 'lesson-1', onAdded } });
    await fireEvent.input(screen.getByRole('textbox'), { target: { value: VIDEO_URL } });
    await fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(probeElements).toHaveLength(1));

    return { ...view, onAdded, probe: probeElements[0] };
  }

  async function settle() {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await tick();
  }

  it('adds the link once its metadata loads', async () => {
    const { probe, onAdded } = await submitLink();
    probe.dispatchEvent(new Event('loadedmetadata'));

    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1));
    expect(addExternalVideosToLesson).toHaveBeenCalledWith({
      links: [VIDEO_URL],
      type: 'generic',
      lessonId: 'lesson-1'
    });
  });

  it('adds nothing when the dialog closes during the check', async () => {
    const { probe, onAdded } = await submitLink();
    lessonVideoUpload.update((state) => ({ ...state, isModalOpen: false }));
    await tick();

    expect(probe.hasAttribute('src')).toBe(false);

    probe.dispatchEvent(new Event('loadedmetadata'));
    await settle();

    expect(addExternalVideosToLesson).not.toHaveBeenCalled();
    expect(onAdded).not.toHaveBeenCalled();
  });

  it('adds nothing when the form is removed during the check', async () => {
    const { probe, unmount } = await submitLink();
    unmount();

    expect(probe.hasAttribute('src')).toBe(false);

    probe.dispatchEvent(new Event('loadedmetadata'));
    await settle();

    expect(addExternalVideosToLesson).not.toHaveBeenCalled();
  });

  it('keeps checking while other upload state changes', async () => {
    const { probe } = await submitLink();
    lessonVideoUpload.update((state) => ({ ...state, uploadProgress: 50 }));
    await tick();
    probe.dispatchEvent(new Event('loadedmetadata'));

    await waitFor(() => expect(addExternalVideosToLesson).toHaveBeenCalledTimes(1));
  });
});

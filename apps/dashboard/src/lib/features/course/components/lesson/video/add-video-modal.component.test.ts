import { cleanup, render, waitFor } from '@testing-library/svelte/svelte5';
import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { embedLink, snackbar } = vi.hoisted(() => {
  window.matchMedia = (media) =>
    ({ media, matches: false, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;

  return {
    embedLink: { mountCount: 0, getOnAdded: (): (() => void) => () => {} },
    snackbar: { success: vi.fn() }
  };
});

vi.mock('./embed-link.svelte', () => ({
  default: (_anchor: unknown, props: { onAdded: () => void }) => {
    embedLink.mountCount += 1;
    embedLink.getOnAdded = () => props.onAdded;
  }
}));
vi.mock('./youtube-video.svelte', () => ({ default: () => {} }));
vi.mock('./vimeo-video.svelte', () => ({ default: () => {} }));
vi.mock('./upload-video.svelte', () => ({ default: () => {} }));
vi.mock('./library-video.svelte', () => ({ default: () => {} }));
vi.mock('./google-drive-video.svelte', () => ({ default: () => {} }));
vi.mock('$features/ui/snackbar/store', () => ({ snackbar }));
vi.mock('$lib/utils/store/org', async () => {
  const { readable } = await import('svelte/store');

  return { canUploadLessonMedia: readable(true) };
});
vi.mock('$features/course/components/lesson/store', async () => {
  const { writable } = await import('svelte/store');

  return { lessonVideoUpload: writable({ isModalOpen: false, isUploading: false }) };
});
vi.mock('$lib/utils/functions/translations', async () => {
  const { readable } = await import('svelte/store');

  return { t: readable((key: string) => key) };
});

import { lessonVideoUpload } from '$features/course/components/lesson/store';
import AddVideoModal from './add-video-modal.svelte';

describe('AddVideoModal', () => {
  const isOpen = () => get(lessonVideoUpload).isModalOpen;

  beforeEach(() => {
    embedLink.mountCount = 0;
    snackbar.success.mockReset();
    lessonVideoUpload.update((state) => ({ ...state, isModalOpen: false }));
  });

  afterEach(cleanup);

  async function openDialog() {
    const nextMount = embedLink.mountCount + 1;
    lessonVideoUpload.update((state) => ({ ...state, isModalOpen: true }));
    await waitFor(() => expect(embedLink.mountCount).toBe(nextMount));

    return embedLink.getOnAdded();
  }

  async function closeDialog() {
    lessonVideoUpload.update((state) => ({ ...state, isModalOpen: false }));
    await waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  }

  it('closes once a link is saved to the library', async () => {
    const onLinkSaved = vi.fn();
    render(AddVideoModal, { props: { onLinkSaved } });
    const onAdded = await openDialog();

    onAdded();

    expect(isOpen()).toBe(false);
    expect(snackbar.success).toHaveBeenCalledTimes(1);
    expect(onLinkSaved).toHaveBeenCalledTimes(1);
  });

  it('stays open when the save belongs to an earlier dialog', async () => {
    const onLinkSaved = vi.fn();
    render(AddVideoModal, { props: { onLinkSaved } });
    const onAddedEarlier = await openDialog();
    await closeDialog();
    await openDialog();

    onAddedEarlier();

    expect(isOpen()).toBe(true);
    expect(snackbar.success).toHaveBeenCalledTimes(1);
    expect(onLinkSaved).toHaveBeenCalledTimes(1);
  });
});

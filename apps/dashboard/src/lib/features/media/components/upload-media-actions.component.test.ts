import { cleanup, render } from '@testing-library/svelte/svelte5';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { modal } = vi.hoisted(() => ({ modal: { onLinkSaved: () => {} } }));

vi.mock('$features/course/components/lesson', () => ({
  AddVideoModal: (_anchor: unknown, props: { onLinkSaved: () => void }) => {
    modal.onLinkSaved = props.onLinkSaved;
  }
}));
vi.mock('$features/course/components/lesson/store', async () => {
  const { writable } = await import('svelte/store');

  return { lessonVideoUpload: writable({ isModalOpen: false }) };
});
vi.mock('$features/media/api', () => ({ mediaUploadManager: { completedCount: 0, open: vi.fn() } }));
vi.mock('$lib/utils/functions/translations', async () => {
  const { readable } = await import('svelte/store');

  return { t: readable((key: string) => key) };
});

import { lessonVideoUpload } from '$features/course/components/lesson/store';
import UploadMediaActions from './upload-media-actions.svelte';

describe('UploadMediaActions', () => {
  beforeEach(() => {
    lessonVideoUpload.update((state) => ({ ...state, isModalOpen: false }));
  });

  afterEach(cleanup);

  async function setDialogOpen(isModalOpen: boolean) {
    lessonVideoUpload.update((state) => ({ ...state, isModalOpen }));
    await tick();
  }

  it('refreshes once when saving a link closes the dialog', async () => {
    const onUploaded = vi.fn();
    render(UploadMediaActions, { props: { onUploaded } });
    await setDialogOpen(true);

    lessonVideoUpload.update((state) => ({ ...state, isModalOpen: false }));
    modal.onLinkSaved();
    await tick();

    expect(onUploaded).toHaveBeenCalledTimes(1);
  });

  it('refreshes again when a link is saved after the dialog was closed', async () => {
    const onUploaded = vi.fn();
    render(UploadMediaActions, { props: { onUploaded } });
    await setDialogOpen(true);
    await setDialogOpen(false);
    expect(onUploaded).toHaveBeenCalledTimes(1);

    modal.onLinkSaved();

    expect(onUploaded).toHaveBeenCalledTimes(2);
  });

  it('waits for the reopened dialog to close before refreshing for an older save', async () => {
    const onUploaded = vi.fn();
    render(UploadMediaActions, { props: { onUploaded } });
    await setDialogOpen(true);
    await setDialogOpen(false);
    await setDialogOpen(true);

    modal.onLinkSaved();
    expect(onUploaded).toHaveBeenCalledTimes(1);

    await setDialogOpen(false);
    expect(onUploaded).toHaveBeenCalledTimes(2);
  });
});

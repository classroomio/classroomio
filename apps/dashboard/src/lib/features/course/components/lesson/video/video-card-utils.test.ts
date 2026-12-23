import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { lessonApi, mediaApi } = vi.hoisted(() => ({
  lessonApi: { lesson: { videos: [] as { type: string; link: string }[] }, updateLessonState: vi.fn() },
  mediaApi: { createAsset: vi.fn(), createAndAttachAsset: vi.fn() }
}));

vi.mock('$features/course/api', () => ({ lessonApi }));
vi.mock('$features/media/api', () => ({ mediaApi }));
vi.mock('$features/media/api/library-asset-cache.svelte', () => ({ libraryAssetCache: {} }));
vi.mock('$features/ui/snackbar/store', () => ({ snackbar: { error: vi.fn(), info: vi.fn() } }));

import { captureLessonVideoPicks } from '../media-picks';
import { addExternalVideosToLesson } from './video-card-utils';

const VIDEO_URL = 'https://cdn.example.com/clip.mp4';

function holdSave(save: typeof mediaApi.createAsset, saved: unknown): () => void {
  let finishSave = () => {};
  save.mockReturnValueOnce(
    new Promise((resolve) => {
      finishSave = () => resolve(saved);
    })
  );

  return () => finishSave();
}

describe('addExternalVideosToLesson', () => {
  let stopCaptures: (() => void)[];

  beforeEach(() => {
    stopCaptures = [];
    lessonApi.lesson.videos = [];
    lessonApi.updateLessonState.mockReset();
    mediaApi.createAsset.mockReset().mockResolvedValue({ id: 'asset-1' });
    mediaApi.createAndAttachAsset.mockReset().mockResolvedValue({ asset: { id: 'asset-1' } });
  });

  afterEach(() => {
    for (const stopCapture of stopCaptures) stopCapture();
  });

  function openPicker() {
    const onPick = vi.fn();
    const close = captureLessonVideoPicks(onPick);
    stopCaptures.push(close);

    return { onPick, close };
  }

  it('gives the saved video to the picker that asked for it', async () => {
    const { onPick } = openPicker();

    await addExternalVideosToLesson({ links: [VIDEO_URL], type: 'generic' });

    expect(onPick).toHaveBeenCalledWith([expect.objectContaining({ link: VIDEO_URL, assetId: 'asset-1' })]);
  });

  it('does not give a late video to the picker opened after the first one closed', async () => {
    const finishSave = holdSave(mediaApi.createAsset, { id: 'asset-1' });
    const first = openPicker();
    const adding = addExternalVideosToLesson({ links: [VIDEO_URL], type: 'generic' });
    first.close();
    const second = openPicker();

    finishSave();
    await adding;

    expect(first.onPick).not.toHaveBeenCalled();
    expect(second.onPick).not.toHaveBeenCalled();
  });

  it('does not list a late video on the lesson when its picker has closed', async () => {
    const finishSave = holdSave(mediaApi.createAndAttachAsset, { asset: { id: 'asset-1' } });
    const { onPick, close } = openPicker();
    const adding = addExternalVideosToLesson({ links: [VIDEO_URL], type: 'generic', lessonId: 'lesson-1' });
    close();

    finishSave();
    await adding;

    expect(onPick).not.toHaveBeenCalled();
    expect(lessonApi.updateLessonState).not.toHaveBeenCalled();
  });

  it('skips the links in the given existing videos, even when the lesson has changed since', async () => {
    const attachedUrl = 'https://cdn.example.com/removed.mp4';
    const { onPick } = openPicker();

    await addExternalVideosToLesson({
      links: [attachedUrl, VIDEO_URL],
      type: 'generic',
      lessonId: 'lesson-1',
      existingVideos: [{ type: 'generic', link: attachedUrl }]
    });

    expect(mediaApi.createAndAttachAsset).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith([expect.objectContaining({ link: VIDEO_URL })]);
  });
});

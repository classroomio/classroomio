import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { lessonApi, mediaApi, snackbar } = vi.hoisted(() => ({
  lessonApi: { lesson: { videos: [] as { type: string; link: string }[] }, updateLessonState: vi.fn() },
  mediaApi: { createAsset: vi.fn() },
  snackbar: { success: vi.fn(), error: vi.fn(), info: vi.fn() }
}));

vi.mock('$features/course/api', () => ({ lessonApi }));
vi.mock('$features/media/api', () => ({ mediaApi }));
vi.mock('$features/media/api/library-asset-cache.svelte', () => ({ libraryAssetCache: {} }));
vi.mock('$features/ui/snackbar/store', () => ({ snackbar }));

import { captureLessonVideoPicks } from '../media-picks';
import { addExternalVideosToLesson } from './video-card-utils';

const VIDEO_URL = 'https://cdn.example.com/clip.mp4';
const ATTACHED_URL = 'https://cdn.example.com/attached.mp4';
const SAVED_TO_LIBRARY = 'snackbar.media_manager.video_added';

describe('addExternalVideosToLesson', () => {
  let stopCaptures: (() => void)[];

  beforeEach(() => {
    stopCaptures = [];
    vi.clearAllMocks();
    lessonApi.lesson.videos = [];
    mediaApi.createAsset.mockReset().mockResolvedValue({ id: 'asset-1' });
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

  function holdSave(): () => void {
    let finishSave = () => {};
    mediaApi.createAsset.mockReturnValueOnce(
      new Promise((resolve) => {
        finishSave = () => resolve({ id: 'asset-1' });
      })
    );

    return () => finishSave();
  }

  it('gives the saved video to the picker that asked for it', async () => {
    const { onPick } = openPicker();

    await addExternalVideosToLesson({ links: [VIDEO_URL], type: 'generic' });

    expect(onPick).toHaveBeenCalledWith([expect.objectContaining({ link: VIDEO_URL, assetId: 'asset-1' })]);
    expect(snackbar.success).not.toHaveBeenCalled();
  });

  it('does not give a late video to the picker opened after the first one closed', async () => {
    const finishSave = holdSave();
    const first = openPicker();
    const adding = addExternalVideosToLesson({ links: [VIDEO_URL], type: 'generic' });
    first.close();
    const second = openPicker();

    finishSave();
    await adding;

    expect(first.onPick).not.toHaveBeenCalled();
    expect(second.onPick).not.toHaveBeenCalled();
    expect(snackbar.success).toHaveBeenCalledWith(SAVED_TO_LIBRARY);
  });

  it.each(['lesson-1', undefined])(
    'says a late video is in the library when its picker has closed (lesson: %s)',
    async (lessonId) => {
      const finishSave = holdSave();
      const { onPick, close } = openPicker();
      const adding = addExternalVideosToLesson({ links: [VIDEO_URL], type: 'generic', lessonId });
      close();

      finishSave();
      await adding;

      expect(onPick).not.toHaveBeenCalled();
      expect(lessonApi.updateLessonState).not.toHaveBeenCalled();
      expect(snackbar.success).toHaveBeenCalledWith(SAVED_TO_LIBRARY);
    }
  );

  it('compares the links with the videos the lesson has when the save starts', async () => {
    const { onPick } = openPicker();
    lessonApi.lesson.videos = [{ type: 'generic', link: ATTACHED_URL }];

    await addExternalVideosToLesson({ links: [ATTACHED_URL, VIDEO_URL], type: 'generic', lessonId: 'lesson-1' });

    expect(onPick).toHaveBeenCalledWith([expect.objectContaining({ link: VIDEO_URL })]);
    expect(snackbar.info).toHaveBeenCalledTimes(1);
  });

  it('reports known duplicates without adding them, even when the lesson no longer has them', async () => {
    const { onPick } = openPicker();

    await addExternalVideosToLesson({
      links: [VIDEO_URL],
      duplicateLinks: [ATTACHED_URL],
      type: 'generic',
      lessonId: 'lesson-1'
    });

    expect(mediaApi.createAsset).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith([expect.objectContaining({ link: VIDEO_URL })]);
    expect(snackbar.info).toHaveBeenCalledTimes(1);
  });

  it('says every link is a duplicate when only known duplicates are left', async () => {
    const onAdded = vi.fn();

    await addExternalVideosToLesson({ links: [], duplicateLinks: [ATTACHED_URL], type: 'generic', onAdded });

    expect(snackbar.error).toHaveBeenCalledTimes(1);
    expect(mediaApi.createAsset).not.toHaveBeenCalled();
    expect(onAdded).not.toHaveBeenCalled();
  });

  it('calls onAdded only when a link was saved', async () => {
    const onAdded = vi.fn();

    await addExternalVideosToLesson({ links: [VIDEO_URL], type: 'generic', onAdded });
    expect(onAdded).toHaveBeenCalledTimes(1);

    mediaApi.createAsset.mockResolvedValue(null);
    await addExternalVideosToLesson({ links: [VIDEO_URL], type: 'generic', onAdded });
    expect(onAdded).toHaveBeenCalledTimes(1);
  });
});

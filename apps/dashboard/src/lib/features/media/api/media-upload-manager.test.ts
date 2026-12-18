import { describe, expect, it, vi } from 'vitest';

vi.mock('./media-file-transfer', () => ({
  encodesVideoInBrowser: () => true,
  uploadMediaFile: vi.fn()
}));

import { VideoSourceError } from '$features/course/components/lesson/video/video-source';
import { t } from '$lib/utils/functions/translations';
import { MediaUploadManager } from './media-upload-manager.svelte';

const LIMITS = { video: 1024 * 1024 * 1024, document: 5 * 1024 * 1024 };

function videoFile(name: string) {
  return new File(['x'], name, { type: 'video/mp4' });
}

function controlledTransfer() {
  const resolvers: (() => void)[] = [];
  const transfer = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        resolvers.push(resolve);
      })
  );

  return { transfer, resolvers };
}

describe('MediaUploadManager encode cap', () => {
  it('starts two videos and holds the rest until one finishes', async () => {
    const { transfer, resolvers } = controlledTransfer();
    const manager = new MediaUploadManager(transfer);

    manager.add([videoFile('a.mp4'), videoFile('b.mp4'), videoFile('c.mp4')], LIMITS);

    expect(transfer).toHaveBeenCalledTimes(2);

    resolvers[0]();
    await vi.waitFor(() => expect(transfer).toHaveBeenCalledTimes(3));
  });

  it('keeps a removed video holding its slot until its transfer has stopped', async () => {
    const { transfer, resolvers } = controlledTransfer();
    const manager = new MediaUploadManager(transfer);

    manager.add([videoFile('a.mp4'), videoFile('b.mp4'), videoFile('c.mp4')], LIMITS);
    manager.remove(manager.items[0].id);

    expect(transfer).toHaveBeenCalledTimes(2);

    resolvers[0]();
    await vi.waitFor(() => expect(transfer).toHaveBeenCalledTimes(3));
  });
});

describe('MediaUploadManager errors', () => {
  it('shows the file problem instead of the internal error text', async () => {
    const transfer = vi.fn(async () => {
      throw new VideoSourceError('not_video');
    });
    const manager = new MediaUploadManager(transfer);

    manager.add([videoFile('notes.mp4')], LIMITS);

    await vi.waitFor(() => expect(manager.items[0].status).toBe('error'));
    expect(manager.items[0].errorMessage).toBe(t.get('hls_upload.source_error.not_video'));
    expect(manager.items[0].errorMessage).not.toBe('Video source rejected: not_video');
  });
});

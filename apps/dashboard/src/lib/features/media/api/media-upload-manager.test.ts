import { describe, expect, it, vi } from 'vitest';

vi.mock('./media-file-transfer', () => ({
  encodesVideoInBrowser: () => true,
  uploadMediaFile: vi.fn()
}));

import { MediaUploadManager } from './media-upload-manager.svelte';

const LIMITS = {
  video: 1024 * 1024 * 1024,
  document: 5 * 1024 * 1024,
  image: 5 * 1024 * 1024,
  scorm: 500 * 1024 * 1024
};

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

describe('MediaUploadManager kind filter', () => {
  it('rejects files of another kind as unsupported when a kind is given', () => {
    const { transfer } = controlledTransfer();
    const manager = new MediaUploadManager(transfer);
    const documentFile = new File(['x'], 'notes.pdf', { type: 'application/pdf' });

    const rejections = manager.add([videoFile('a.mp4'), documentFile], LIMITS, 'video');

    expect(rejections).toEqual([{ file: documentFile, reason: 'unsupported_type' }]);
    expect(manager.items.map((item) => item.kind)).toEqual(['video']);
  });

  it('accepts videos and documents together when no kind is given', () => {
    const { transfer } = controlledTransfer();
    const manager = new MediaUploadManager(transfer);
    const documentFile = new File(['x'], 'notes.pdf', { type: 'application/pdf' });

    const rejections = manager.add([videoFile('a.mp4'), documentFile], LIMITS);

    expect(rejections).toEqual([]);
    expect(manager.items.map((item) => item.kind)).toEqual(['video', 'document']);
  });
});

describe('MediaUploadManager library changes', () => {
  it('counts added links and finished uploads as library changes', async () => {
    const { transfer, resolvers } = controlledTransfer();
    const manager = new MediaUploadManager(transfer);

    manager.recordAddedLink();
    expect(manager.libraryChangeCount).toBe(1);

    manager.add([videoFile('a.mp4')], LIMITS);
    resolvers[0]();

    await vi.waitFor(() => expect(manager.libraryChangeCount).toBe(2));
  });
});

describe('MediaUploadManager processing', () => {
  it('shows a SCORM package as processing until the server finishes, and keeps it in flight', async () => {
    let finish: () => void = () => {};
    const transfer = vi.fn(
      (_file: File, _kind: string, options: { onProcessing: () => void }) =>
        new Promise<void>((resolve) => {
          options.onProcessing();
          finish = resolve;
        })
    );
    const manager = new MediaUploadManager(transfer);

    manager.add([new File(['x'], 'safety.zip', { type: 'application/zip' })], LIMITS, 'scorm');

    expect(manager.items[0].status).toBe('processing');
    expect(manager.isUploading).toBe(true);

    finish();
    await vi.waitFor(() => expect(manager.items[0].status).toBe('done'));
  });
});

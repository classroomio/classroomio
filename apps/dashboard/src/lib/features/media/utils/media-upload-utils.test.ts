import { describe, expect, it } from 'vitest';

import { MEDIA_UPLOAD_MAX_FILE_BYTES } from './constants';
import {
  THUMBNAIL_REGENERATE_ACCESS,
  getMediaUploadAcceptAttribute,
  getMediaUploadExtensions,
  getMediaUploadOverallProgress,
  getMediaUploadSummary,
  getThumbnailRegenerateAccess,
  isMediaUploadInFlight,
  pickUploadsToStart,
  resolveMediaUpload,
  resolveMediaUploadSizeLimits,
  splitFilesByStorage
} from './media-upload-utils';
import type { MediaUploadItem } from './types';

function uploadItem(overrides: Partial<MediaUploadItem>): MediaUploadItem {
  return {
    id: crypto.randomUUID(),
    file: new File(['x'], 'lesson.mp4', { type: 'video/mp4' }),
    kind: 'video',
    status: 'uploading',
    progress: 0,
    errorMessage: null,
    ...overrides
  };
}

describe('resolveMediaUpload', () => {
  it('sorts videos and documents into their asset kind', () => {
    expect(resolveMediaUpload(new File(['x'], 'lesson.mp4', { type: 'video/mp4' }))).toEqual({
      kind: 'video',
      mimeType: 'video/mp4'
    });
    expect(resolveMediaUpload(new File(['x'], 'handbook.pdf', { type: 'application/pdf' }))).toEqual({
      kind: 'document',
      mimeType: 'application/pdf'
    });
  });

  it('resolves the type from the extension when the browser reports none', () => {
    expect(resolveMediaUpload(new File(['x'], 'recording.mkv', { type: '' }))).toEqual({
      kind: 'video',
      mimeType: 'video/x-matroska'
    });
  });

  it('sorts images and ZIP files into images and SCORM packages', () => {
    expect(resolveMediaUpload(new File(['x'], 'cover.png', { type: 'image/png' }))).toEqual({
      kind: 'image',
      mimeType: 'image/png'
    });
    expect(resolveMediaUpload(new File(['x'], 'safety.ZIP', { type: '' }))).toEqual({
      kind: 'scorm',
      mimeType: 'application/zip'
    });
  });

  it('rejects files the media library does not accept', () => {
    expect(resolveMediaUpload(new File(['x'], 'song.mp3', { type: 'audio/mpeg' }))).toBeNull();
    expect(resolveMediaUpload(new File(['x'], 'diagram.svg', { type: 'image/svg+xml' }))).toBeNull();
  });
});

describe('resolveMediaUploadSizeLimits', () => {
  it('uses the deployment limits when they are below 1 GB', () => {
    const deployment = {
      videoBytes: 800 * 1024 * 1024,
      documentBytes: 5 * 1024 * 1024,
      imageBytes: 5 * 1024 * 1024,
      scormBytes: 500 * 1024 * 1024
    };

    expect(resolveMediaUploadSizeLimits(deployment)).toEqual({
      video: deployment.videoBytes,
      document: deployment.documentBytes,
      image: deployment.imageBytes,
      scorm: deployment.scormBytes
    });
  });

  it('never exceeds 1 GB', () => {
    const limits = resolveMediaUploadSizeLimits({
      videoBytes: 4 * MEDIA_UPLOAD_MAX_FILE_BYTES,
      documentBytes: 4 * MEDIA_UPLOAD_MAX_FILE_BYTES,
      imageBytes: 4 * MEDIA_UPLOAD_MAX_FILE_BYTES,
      scormBytes: 4 * MEDIA_UPLOAD_MAX_FILE_BYTES
    });

    expect(limits).toEqual({
      video: MEDIA_UPLOAD_MAX_FILE_BYTES,
      document: MEDIA_UPLOAD_MAX_FILE_BYTES,
      image: MEDIA_UPLOAD_MAX_FILE_BYTES,
      scorm: MEDIA_UPLOAD_MAX_FILE_BYTES
    });
  });
});

describe('getMediaUploadOverallProgress', () => {
  it('averages every file and counts finished ones as complete', () => {
    const items = [
      uploadItem({ status: 'done', progress: 100 }),
      uploadItem({ progress: 50 }),
      uploadItem({ status: 'queued' })
    ];

    expect(getMediaUploadOverallProgress(items)).toBe(50);
  });

  it('stays below 100 until every file is done', () => {
    const items = [uploadItem({ status: 'done', progress: 100 }), uploadItem({ progress: 99 })];

    expect(getMediaUploadOverallProgress(items)).toBe(99);
  });

  it('is 0 for an empty list', () => {
    expect(getMediaUploadOverallProgress([])).toBe(0);
  });
});

describe('pickUploadsToStart', () => {
  const isEncodedVideo = (item: MediaUploadItem) => item.kind === 'video';
  const queuedVideo = () => uploadItem({ status: 'queued', kind: 'video' });
  const queuedDocument = () => uploadItem({ status: 'queued', kind: 'document' });

  it('starts at most two encoded videos at once', () => {
    const items = [queuedVideo(), queuedVideo(), queuedVideo(), queuedVideo(), queuedVideo()];

    expect(pickUploadsToStart(items, isEncodedVideo)).toEqual(items.slice(0, 2));
  });

  it('lets documents start behind videos that are waiting for an encode slot', () => {
    const items = [queuedVideo(), queuedVideo(), queuedVideo(), queuedDocument(), queuedDocument()];

    const picked = pickUploadsToStart(items, isEncodedVideo);

    expect(picked).toEqual([items[0], items[1], items[3], items[4]]);
  });

  it('counts videos that are already uploading against the encode cap', () => {
    const items = [uploadItem({ status: 'uploading', kind: 'video' }), queuedVideo(), queuedVideo(), queuedDocument()];

    expect(pickUploadsToStart(items, isEncodedVideo)).toEqual([items[1], items[3]]);
  });

  it('never exceeds five transfers in total', () => {
    const items = [
      uploadItem({ status: 'uploading', kind: 'document' }),
      uploadItem({ status: 'uploading', kind: 'document' }),
      uploadItem({ status: 'uploading', kind: 'document' }),
      queuedDocument(),
      queuedDocument(),
      queuedDocument()
    ];

    expect(pickUploadsToStart(items, isEncodedVideo)).toEqual([items[3], items[4]]);
  });

  it('does not cap videos that are not encoded in the browser', () => {
    const items = [queuedVideo(), queuedVideo(), queuedVideo(), queuedVideo(), queuedVideo()];

    expect(pickUploadsToStart(items, () => false)).toEqual(items);
  });

  it('starts one SCORM package at a time and lets other files start behind it', () => {
    const queuedPackage = () => uploadItem({ status: 'queued', kind: 'scorm' });
    const items = [queuedPackage(), queuedPackage(), queuedDocument()];

    expect(pickUploadsToStart(items, isEncodedVideo)).toEqual([items[0], items[2]]);
  });

  it('keeps a SCORM package that is processing against the cap', () => {
    const items = [
      uploadItem({ status: 'processing', kind: 'scorm' }),
      uploadItem({ status: 'queued', kind: 'scorm' })
    ];

    expect(pickUploadsToStart(items, isEncodedVideo)).toEqual([]);
  });
});

describe('isMediaUploadInFlight', () => {
  it('counts a file the server is still processing as in flight', () => {
    expect(isMediaUploadInFlight(uploadItem({ status: 'processing' }))).toBe(true);
    expect(isMediaUploadInFlight(uploadItem({ status: 'done' }))).toBe(false);
  });
});

describe('getMediaUploadAcceptAttribute', () => {
  it('accepts only video types for videos', () => {
    const accept = getMediaUploadAcceptAttribute('video').split(',');

    expect(accept).toContain('video/mp4');
    expect(accept).toContain('.mkv');
    expect(accept).not.toContain('application/pdf');
  });

  it('accepts only document types for documents', () => {
    const accept = getMediaUploadAcceptAttribute('document').split(',');

    expect(accept).toContain('application/pdf');
    expect(accept).toContain('.ipynb');
    expect(accept).not.toContain('video/mp4');
  });

  it('accepts image types for images and ZIP files for SCORM packages', () => {
    expect(getMediaUploadAcceptAttribute('image').split(',')).toContain('image/png');
    expect(getMediaUploadAcceptAttribute('scorm').split(',')).toEqual([
      '.zip',
      'application/zip',
      'application/x-zip-compressed'
    ]);
  });
});

describe('getMediaUploadExtensions', () => {
  it('lists the video extensions', () => {
    expect(getMediaUploadExtensions('video')).toEqual(['MP4', 'MOV', 'AVI', 'MKV']);
  });

  it('lists the document extensions without video extensions', () => {
    const extensions = getMediaUploadExtensions('document');

    expect(extensions).toContain('PDF');
    expect(extensions).toContain('DOCX');
    expect(extensions).not.toContain('MP4');
  });

  it('lists the image extensions and ZIP for SCORM packages', () => {
    expect(getMediaUploadExtensions('image')).toEqual(['JPG', 'PNG', 'WEBP', 'GIF']);
    expect(getMediaUploadExtensions('scorm')).toEqual(['ZIP']);
  });
});

describe('getMediaUploadSummary', () => {
  it('counts finished files while uploads run', () => {
    expect(getMediaUploadSummary({ isUploading: true, doneCount: 1, failedCount: 1, total: 3 })).toEqual({
      key: 'media_manager.upload.summary.uploading',
      values: { done: 1, total: 3 }
    });
  });

  it('reports failures once uploads stop', () => {
    expect(getMediaUploadSummary({ isUploading: false, doneCount: 2, failedCount: 1, total: 3 })).toEqual({
      key: 'media_manager.upload.summary.failed',
      values: { count: 1, total: 3 }
    });
  });

  it('reports completion when every file finished', () => {
    expect(getMediaUploadSummary({ isUploading: false, doneCount: 3, failedCount: 0, total: 3 })).toEqual({
      key: 'media_manager.upload.summary.completed',
      values: { count: 3 }
    });
  });
});

describe('splitFilesByStorage', () => {
  const MEGABYTE = 1024 ** 2;
  const fileOfSize = (name: string, bytes: number) => ({ name, size: bytes }) as File;

  it('accepts files while they fit and refuses the ones that do not', () => {
    const small = fileOfSize('small.pdf', 30 * MEGABYTE);
    const large = fileOfSize('large.mp4', 80 * MEGABYTE);
    const tiny = fileOfSize('tiny.pdf', 10 * MEGABYTE);

    const result = splitFilesByStorage([small, large, tiny], { used: 50 * MEGABYTE, limit: 100 * MEGABYTE }, 0);

    expect(result.accepted).toEqual([small, tiny]);
    expect(result.overLimit).toEqual([large]);
  });

  it('counts uploads already in progress against the space left', () => {
    const file = fileOfSize('lesson.mp4', 30 * MEGABYTE);

    const result = splitFilesByStorage([file], { used: 50 * MEGABYTE, limit: 100 * MEGABYTE }, 25 * MEGABYTE);

    expect(result.overLimit).toEqual([file]);
  });

  it('lets everything through on an unlimited plan or before usage has loaded', () => {
    const file = fileOfSize('huge.mp4', 5000 * MEGABYTE);

    expect(splitFilesByStorage([file], { used: 0, limit: null }, 0).accepted).toEqual([file]);
    expect(splitFilesByStorage([file], undefined, 0).accepted).toEqual([file]);
  });
});

describe('getThumbnailRegenerateAccess', () => {
  it('hides regeneration for videos with no uploaded file, whatever the plan', () => {
    expect(getThumbnailRegenerateAccess(false, true)).toBe(THUMBNAIL_REGENERATE_ACCESS.UNAVAILABLE);
    expect(getThumbnailRegenerateAccess(false, false)).toBe(THUMBNAIL_REGENERATE_ACCESS.UNAVAILABLE);
  });

  it('locks regeneration behind an upgrade when the plan lacks it', () => {
    expect(getThumbnailRegenerateAccess(true, false)).toBe(THUMBNAIL_REGENERATE_ACCESS.LOCKED);
  });

  it('offers regeneration for uploaded videos on plans that include it', () => {
    expect(getThumbnailRegenerateAccess(true, true)).toBe(THUMBNAIL_REGENERATE_ACCESS.AVAILABLE);
  });
});

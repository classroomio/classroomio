import { describe, expect, it } from 'vitest';

import { getHls1080FailureMessageKey, getHls1080StatusAfterFailure } from './hls-1080-failure';
import { HlsEncoderError } from './hls-upload-put';
import { VideoSourceError } from './video-source';

describe('getHls1080FailureMessageKey', () => {
  it.each([
    ['empty', 'hls_upload.source_error.empty'],
    ['not_video', 'hls_upload.source_error.not_video'],
    ['unreadable', 'hls_upload.source_error.unreadable'],
    ['below_1080', 'hls_upload.source_error.below_1080']
  ] as const)('names the %s file problem', (problem, key) => {
    expect(getHls1080FailureMessageKey(new VideoSourceError(problem))).toBe(key);
  });

  it('explains a browser without WebCodecs', () => {
    const error = new HlsEncoderError('webcodecs_unsupported', 'missing');

    expect(getHls1080FailureMessageKey(error)).toBe('hls_upload.error.webcodecs_unsupported');
  });

  it('falls back to the generic failure for anything else', () => {
    expect(getHls1080FailureMessageKey(new HlsEncoderError('upload_failed', 'PUT failed'))).toBe(
      'snackbar.lesson_video.generate_1080_failed'
    );
  });
});

describe('getHls1080StatusAfterFailure', () => {
  it('leaves the status alone when the file was never accepted', () => {
    const error = new VideoSourceError('empty');

    expect(getHls1080StatusAfterFailure(error, { sourceAccepted: false, statusBeforeRun: undefined })).toBeNull();
  });

  it('restores the earlier status when an accepted file becomes unreadable', () => {
    const error = new VideoSourceError('unreadable');

    expect(getHls1080StatusAfterFailure(error, { sourceAccepted: true, statusBeforeRun: 'failed' })).toBe('failed');
    expect(getHls1080StatusAfterFailure(error, { sourceAccepted: true, statusBeforeRun: undefined })).toBe('none');
  });

  it('marks an accepted run that failed for another reason as failed', () => {
    const error = new HlsEncoderError('upload_failed', 'PUT failed');

    expect(getHls1080StatusAfterFailure(error, { sourceAccepted: true, statusBeforeRun: 'none' })).toBe('failed');
  });
});

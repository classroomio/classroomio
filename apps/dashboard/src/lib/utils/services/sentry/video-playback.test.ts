import { describe, expect, it } from 'vitest';
import type { VideoPlaybackError } from '@cio/ui/custom/media-player';
import { toVideoPlaybackSentryEvent } from './video-playback';

const UNSUPPORTED_SOURCE: VideoPlaybackError = {
  sourceType: 'generic',
  hls: false,
  mediaErrorCode: 4,
  mediaErrorName: 'MEDIA_ERR_SRC_NOT_SUPPORTED',
  mediaErrorMessage: 'MEDIA_ELEMENT_ERROR: Format error',
  fileExtension: null,
  networkState: 3,
  readyState: 0
};

describe('toVideoPlaybackSentryEvent', () => {
  it('names the media error, source type and extension in the message', () => {
    const event = toVideoPlaybackSentryEvent(UNSUPPORTED_SOURCE);

    expect(event.message).toBe('Video playback failed: MEDIA_ERR_SRC_NOT_SUPPORTED (generic, no file extension)');
  });

  it('includes the file extension when there is one', () => {
    const event = toVideoPlaybackSentryEvent({ ...UNSUPPORTED_SOURCE, sourceType: 'upload', fileExtension: 'mov' });

    expect(event.message).toBe('Video playback failed: MEDIA_ERR_SRC_NOT_SUPPORTED (upload, .mov)');
  });

  it('prefers the hls.js error details for HLS failures', () => {
    const event = toVideoPlaybackSentryEvent({
      sourceType: 'upload',
      hls: true,
      mediaErrorName: 'UNKNOWN_MEDIA_ERROR',
      hlsErrorType: 'networkError',
      hlsErrorDetails: 'manifestLoadError',
      httpStatus: 404,
      fileExtension: 'm3u8'
    });

    expect(event.message).toBe('Video playback failed: manifestLoadError (upload, .m3u8)');
    expect(event.tags).toEqual({
      'video.source_type': 'upload',
      'video.error': 'manifestLoadError',
      'video.hls': 'true'
    });
    expect(event.fingerprint).toEqual(['video-playback-error', 'upload', 'manifestLoadError']);
  });

  it('groups by source type and cause', () => {
    const event = toVideoPlaybackSentryEvent(UNSUPPORTED_SOURCE);

    expect(event.fingerprint).toEqual(['video-playback-error', 'generic', 'MEDIA_ERR_SRC_NOT_SUPPORTED']);
  });

  it('carries the full failure as context', () => {
    const event = toVideoPlaybackSentryEvent(UNSUPPORTED_SOURCE);

    expect(event.context).toEqual(UNSUPPORTED_SOURCE);
  });
});

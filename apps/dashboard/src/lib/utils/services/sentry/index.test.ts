import { beforeEach, describe, expect, it, vi } from 'vitest';

const { scope, captureMessage } = vi.hoisted(() => ({
  scope: {
    clearBreadcrumbs: vi.fn(),
    setLevel: vi.fn(),
    setTags: vi.fn(),
    setContext: vi.fn(),
    setFingerprint: vi.fn()
  },
  captureMessage: vi.fn()
}));

vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('$env/dynamic/public', () => ({
  env: {
    PUBLIC_SENTRY_DSN: 'https://public@example.ingest.sentry.io/1',
    PUBLIC_IS_SELFHOSTED: 'false'
  }
}));
vi.mock('@sentry/sveltekit', () => ({
  withScope: (callback: (currentScope: typeof scope) => void) => callback(scope),
  captureMessage,
  setUser: vi.fn()
}));

import { reportVideoPlaybackError } from './index';

describe('reportVideoPlaybackError', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('clears inherited breadcrumbs before transmitting a playback report', () => {
    reportVideoPlaybackError({
      sourceType: 'upload',
      hls: true,
      mediaErrorName: 'UNKNOWN_MEDIA_ERROR',
      hlsErrorType: 'networkError',
      hlsErrorDetails: 'manifestLoadError',
      httpStatus: 404,
      fileExtension: 'm3u8'
    });

    expect(scope.clearBreadcrumbs).toHaveBeenCalledTimes(1);
    expect(scope.setContext).toHaveBeenCalledWith('video_playback', {
      sourceType: 'upload',
      hls: true,
      mediaErrorName: 'UNKNOWN_MEDIA_ERROR',
      hlsErrorType: 'networkError',
      hlsErrorDetails: 'manifestLoadError',
      httpStatus: 404,
      fileExtension: 'm3u8'
    });
    expect(captureMessage).toHaveBeenCalledWith('Video playback failed: manifestLoadError (upload, .m3u8)');
    expect(scope.clearBreadcrumbs.mock.invocationCallOrder[0]).toBeLessThan(captureMessage.mock.invocationCallOrder[0]);
  });
});

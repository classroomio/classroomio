import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Sentry from '@sentry/sveltekit';
import type { ErrorEvent } from '@sentry/sveltekit';

vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('$env/dynamic/public', () => ({
  env: {
    PUBLIC_SENTRY_DSN: 'https://public@example.ingest.sentry.io/1',
    PUBLIC_IS_SELFHOSTED: 'false'
  }
}));

import { reportVideoPlaybackError } from './index';

const MEDIA_URL = 'https://media.example.com/hls/asset-id/master.m3u8?token=secret';

describe('reportVideoPlaybackError', () => {
  let capturedEvents: ErrorEvent[];

  beforeEach(() => {
    capturedEvents = [];
    Sentry.init({
      dsn: 'https://public@example.ingest.sentry.io/1',
      defaultIntegrations: false,
      sendClientReports: false,
      beforeSend: (event) => {
        capturedEvents.push(event);

        return null;
      }
    });
    Sentry.addBreadcrumb({ category: 'fetch', data: { method: 'GET', url: MEDIA_URL, status_code: 404 } });
  });

  afterEach(async () => {
    Sentry.getIsolationScope().clear();
    await Sentry.close();
  });

  it('sends the playback report without the media URLs in earlier breadcrumbs', async () => {
    reportVideoPlaybackError({
      sourceType: 'upload',
      hls: true,
      mediaErrorName: 'UNKNOWN_MEDIA_ERROR',
      hlsErrorType: 'networkError',
      hlsErrorDetails: 'manifestLoadError',
      httpStatus: 404,
      fileExtension: 'm3u8'
    });

    await vi.waitFor(() => expect(capturedEvents).toHaveLength(1));

    const [report] = capturedEvents;
    expect(report.message).toBe('Video playback failed: manifestLoadError (upload, .m3u8)');
    expect(report.contexts?.video_playback).toMatchObject({ hlsErrorDetails: 'manifestLoadError', httpStatus: 404 });
    expect(JSON.stringify(report)).not.toContain('media.example.com');
  });

  it('keeps breadcrumbs on other events', async () => {
    reportVideoPlaybackError({
      sourceType: 'generic',
      hls: false,
      mediaErrorName: 'MEDIA_ERR_SRC_NOT_SUPPORTED',
      fileExtension: null
    });
    Sentry.captureException(new Error('unrelated'));

    await vi.waitFor(() => expect(capturedEvents).toHaveLength(2));

    expect(capturedEvents[0].breadcrumbs ?? []).toEqual([]);
    expect(capturedEvents[1].breadcrumbs).toHaveLength(1);
  });
});

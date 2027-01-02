import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context, Next } from 'hono';
import { Hono } from '@api/utils/hono';

vi.mock('@cio/core/config/env', () => ({ env: { UNSPLASH_API_KEY: 'test-key' } }));

vi.mock('@api/middlewares/rate-limiter', () => ({
  createRateLimiter: () => async (_c: Context, next: Next) => next()
}));

import { unsplashRouter } from '@api/routes/unsplash/unsplash';
import { toUnsplashDownloadUrl } from '@api/utils/unsplash';

const DOWNLOAD_LOCATION = 'https://api.unsplash.com/photos/LBI7cgq3pbM/download?ixid=abc123';

function buildApp(signedIn: boolean) {
  return new Hono()
    .use('*', async (c, next) => {
      if (signedIn) {
        c.set('user', { id: 'user-1' } as never);
        c.set('session', { id: 'session-1' } as never);
      }
      await next();
    })
    .route('/unsplash', unsplashRouter);
}

function postDownload(app: ReturnType<typeof buildApp>, downloadLocation: string) {
  return app.request('/unsplash/download', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ downloadLocation })
  });
}

describe('toUnsplashDownloadUrl', () => {
  it('keeps the ixid and adds the client id', () => {
    const url = new URL(toUnsplashDownloadUrl(DOWNLOAD_LOCATION, 'key')!);

    expect(url.origin).toBe('https://api.unsplash.com');
    expect(url.pathname).toBe('/photos/LBI7cgq3pbM/download');
    expect(url.searchParams.get('ixid')).toBe('abc123');
    expect(url.searchParams.get('client_id')).toBe('key');
  });

  it.each([
    'http://api.unsplash.com/photos/abc/download',
    'https://evil.example.com/photos/abc/download',
    'https://api.unsplash.com.evil.example.com/photos/abc/download',
    'https://user:pass@api.unsplash.com/photos/abc/download',
    'https://api.unsplash.com:8443/photos/abc/download',
    'https://api.unsplash.com/search/photos',
    'https://api.unsplash.com/photos/abc/download/../../me',
    'not a url'
  ])('rejects %s', (location) => {
    expect(toUnsplashDownloadUrl(location, 'key')).toBeNull();
  });

  it('returns null without a client id', () => {
    expect(toUnsplashDownloadUrl(DOWNLOAD_LOCATION, undefined)).toBeNull();
  });
});

describe('POST /unsplash/download', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
  });

  it('rejects a caller without a session', async () => {
    const response = await postDownload(buildApp(false), DOWNLOAD_LOCATION);

    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('pings the Unsplash download endpoint for a signed-in caller', async () => {
    const response = await postDownload(buildApp(true), DOWNLOAD_LOCATION);

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = new URL(fetchMock.mock.calls[0][0]);
    expect(calledUrl.hostname).toBe('api.unsplash.com');
    expect(calledUrl.searchParams.get('client_id')).toBe('test-key');
  });

  it('refuses a download location on another host', async () => {
    const response = await postDownload(buildApp(true), 'https://evil.example.com/photos/abc/download');

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

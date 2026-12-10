vi.mock('@cio/core/config/storage', () => ({
  getStorageConfig: () => ({ bucketVideos: 'videos' }),
  getS3Client: () => ({
    send: async (command: { input: { Key: string } }) => ({
      Body: new Response(`object:${command.input.Key}`).body,
      ContentLength: command.input.Key.length + 7
    })
  })
}));

import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { signHlsPlaybackUrl, verifyHlsToken } from '@cio/core/services/assets/assets';
import { hlsRouter } from '@api/routes/hls';
import { isHlsPathTokenPath, publicApiCors } from '@api/middlewares/cors';
import { withPlaybackUrl } from '@api/services/v1/lessons/playback';

const app = new Hono().route('/hls', hlsRouter);

const ASSET_ID = '7f3c6c2e-3a7b-4d5e-9f10-1a2b3c4d5e6f';
const OTHER_ASSET_ID = '0b6f3f8e-5a2d-4c1e-8f7a-9d8c7b6a5f4e';

function tokenOf(url: string) {
  return new URL(url).pathname.split('/')[4];
}

describe('hls playback urls', () => {
  beforeEach(() => {
    vi.stubEnv('HLS_SIGNING_SECRET', 'test-secret');
    vi.stubEnv('PUBLIC_SERVER_URL', 'https://api.example.com/');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('signs an absolute manifest url whose token verifies for the asset for 4 hours', async () => {
    const { url, expiresAt } = await signHlsPlaybackUrl(ASSET_ID);

    expect(url.startsWith(`https://api.example.com/hls/${ASSET_ID}/t/`)).toBe(true);
    expect(url.endsWith('/master.m3u8')).toBe(true);

    const verified = await verifyHlsToken(tokenOf(url));
    expect(verified?.assetId).toBe(ASSET_ID);

    const lifetimeMs = new Date(expiresAt).getTime() - Date.now();
    expect(lifetimeMs).toBeGreaterThan(3.9 * 60 * 60 * 1000);
    expect(lifetimeMs).toBeLessThanOrEqual(4 * 60 * 60 * 1000);
  });

  it('uses HLS_PLAYBACK_ORIGIN for the url host when set', async () => {
    vi.stubEnv('HLS_PLAYBACK_ORIGIN', 'https://app.example.com/');

    const { url } = await signHlsPlaybackUrl(ASSET_ID);

    expect(url.startsWith(`https://app.example.com/hls/${ASSET_ID}/t/`)).toBe(true);
  });

  it('adds playbackUrl to HLS videos and leaves other videos alone', async () => {
    const hls = await withPlaybackUrl({ type: 'upload', link: '/hls/x', assetId: ASSET_ID, metadata: { hls: true } });
    const external = { type: 'youtube', link: 'https://youtu.be/abc', assetId: undefined };

    expect(hls.playbackUrl).toContain(`/hls/${ASSET_ID}/t/`);
    expect(hls.playbackUrlExpiresAt).toBeTruthy();
    expect(await withPlaybackUrl(external)).toEqual(external);
    expect(await withPlaybackUrl({ type: 'upload', link: 'https://s3', assetId: ASSET_ID })).not.toHaveProperty(
      'playbackUrl'
    );
  });

  it('streams objects relative to the tokenised manifest path with an open origin', async () => {
    const { url } = await signHlsPlaybackUrl(ASSET_ID);
    const token = tokenOf(url);

    const playlist = await app.request(`/hls/${ASSET_ID}/t/${token}/p720/playlist.m3u8`, {
      headers: { origin: 'https://learners.example.com' }
    });

    expect(playlist.status).toBe(200);
    expect(await playlist.text()).toBe(`object:${ASSET_ID}/p720/playlist.m3u8`);
    expect(playlist.headers.get('access-control-allow-origin')).toBe('*');
    expect(playlist.headers.get('content-type')).toBe('application/vnd.apple.mpegurl');

    const cacheControl = playlist.headers.get('cache-control') ?? '';
    expect(cacheControl).not.toContain('immutable');
    expect(Number(/max-age=(\d+)/.exec(cacheControl)?.[1])).toBeLessThanOrEqual(4 * 60 * 60);
  });

  it('keeps a nested manifest path in the signed url', async () => {
    const nested = await withPlaybackUrl({
      type: 'upload',
      link: `/hls/${ASSET_ID}/hls/master.m3u8`,
      assetId: ASSET_ID,
      metadata: { hls: true }
    });
    const root = await withPlaybackUrl({
      type: 'upload',
      link: `/hls/${ASSET_ID}/master.m3u8`,
      assetId: ASSET_ID,
      metadata: { hls: true }
    });

    expect(nested.playbackUrl?.endsWith('/hls/master.m3u8')).toBe(true);
    expect(root.playbackUrl?.endsWith('/master.m3u8')).toBe(true);
    expect(root.playbackUrl).not.toContain('/hls/master.m3u8');
  });

  it('answers a cross-origin preflight for a tokenised path through the app middleware', async () => {
    const { url } = await signHlsPlaybackUrl(ASSET_ID);
    const path = new URL(url).pathname;
    const guarded = new Hono()
      .use('*', async (c, next) => (isHlsPathTokenPath(c.req.path) ? publicApiCors(c, next) : c.text('denied', 403)))
      .route('/hls', hlsRouter);

    const response = await guarded.request(path, {
      method: 'OPTIONS',
      headers: { origin: 'https://learners.example.com', 'access-control-request-method': 'GET' }
    });

    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('access-control-allow-credentials')).toBeNull();
    expect(isHlsPathTokenPath(`/hls/${ASSET_ID}/master.m3u8`)).toBe(false);
  });

  it('rejects an expired token and a token minted for another asset', async () => {
    const { url } = await signHlsPlaybackUrl(OTHER_ASSET_ID);
    const token = tokenOf(url);

    const forWrongAsset = await app.request(`/hls/${ASSET_ID}/t/${token}/master.m3u8`);
    expect(forWrongAsset.status).toBe(403);

    vi.useFakeTimers({ now: Date.now() + 5 * 60 * 60 * 1000 });
    const expired = await app.request(`/hls/${OTHER_ASSET_ID}/t/${token}/master.m3u8`);
    vi.useRealTimers();
    expect(expired.status).toBe(403);
  });

  it('answers preflight for a tokenised path with an open origin and no credentials', async () => {
    const { url } = await signHlsPlaybackUrl(ASSET_ID);
    const response = await app.request(`/hls/${ASSET_ID}/t/${tokenOf(url)}/master.m3u8`, {
      method: 'OPTIONS',
      headers: { origin: 'https://learners.example.com' }
    });

    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('access-control-allow-credentials')).toBeNull();
  });
});

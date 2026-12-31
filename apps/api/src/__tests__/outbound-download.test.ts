import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { pipeline } from 'node:stream/promises';
import { Writable } from 'node:stream';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  ByteLimitStream,
  OutboundDownloadError,
  openGuardedDownload,
  toBodyReadError,
  type TGuardedDownloadOptions
} from '@cio/core/utils/outbound-url/download';

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

const routes = new Map<string, Handler>();
const closedRedirects: string[] = [];
let server: http.Server;
let origin = '';

function options(overrides: Partial<TGuardedDownloadOptions> = {}): TGuardedDownloadOptions {
  return {
    policy: { allowPrivateNetworks: true },
    subject: 'Link',
    userAgent: 'test-agent',
    openTimeoutMs: 2_000,
    idleTimeoutMs: 2_000,
    ...overrides
  };
}

async function readBody(body: NodeJS.ReadableStream): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of body) chunks.push(Buffer.from(chunk as Buffer));

  return Buffer.concat(chunks).toString();
}

beforeAll(async () => {
  server = http.createServer((request, response) => {
    const handler = routes.get(request.url ?? '');
    if (!handler) {
      response.statusCode = 404;
      response.end('missing');
      return;
    }

    handler(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  origin = `http://127.0.0.1:${port}`;

  routes.set('/video.mp4', (request, response) => {
    response.setHeader('content-type', 'video/mp4');
    response.setHeader('x-user-agent', request.headers['user-agent'] ?? '');
    response.setHeader('x-cookie', request.headers.cookie ?? 'none');
    response.end('video-bytes');
  });
  routes.set('/hop', (_request, response) => {
    response.statusCode = 302;
    response.setHeader('location', '/video.mp4');
    response.end();
  });
  routes.set('/loop', (_request, response) => {
    response.statusCode = 302;
    response.setHeader('location', '/loop');
    response.end();
  });
  routes.set('/to-credentials', (_request, response) => {
    response.statusCode = 302;
    response.setHeader('location', `http://user:secret@127.0.0.1:${port}/video.mp4`);
    response.end();
  });
  routes.set('/to-bad-address', (_request, response) => {
    response.statusCode = 302;
    response.setHeader('location', 'http://[not-an-address/');
    response.end();
  });
  routes.set('/endless-hop', (_request, response) => {
    response.statusCode = 302;
    response.setHeader('location', '/video.mp4');
    response.write('x');
    response.on('close', () => closedRedirects.push('/endless-hop'));
  });
  routes.set('/slow-loop', (_request, response) => {
    setTimeout(() => {
      response.statusCode = 302;
      response.setHeader('location', '/slow-loop');
      response.end();
    }, 60);
  });
  routes.set('/stalls', (_request, response) => {
    response.setHeader('content-type', 'video/mp4');
    response.write('first');
  });
  routes.set('/drops', (_request, response) => {
    response.setHeader('content-length', '100');
    response.write('first');
    setTimeout(() => response.destroy(), 20);
  });
  routes.set('/large', (_request, response) => {
    response.write('first');
    setTimeout(() => response.end(Buffer.alloc(4 * 1024 * 1024 - 5, 'x')), 250);
  });
  routes.set('/slow', () => undefined);
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('openGuardedDownload', () => {
  it('returns the body of a direct link without sending credentials', async () => {
    const download = await openGuardedDownload(`${origin}/video.mp4`, options());

    expect(download.status).toBe(200);
    expect(download.headers['x-user-agent']).toBe('test-agent');
    expect(download.headers['x-cookie']).toBe('none');
    expect(download.finalUrl).toBe(`${origin}/video.mp4`);
    expect(await readBody(download.body)).toBe('video-bytes');
  });

  it('follows redirects and reports the URL that answered', async () => {
    const download = await openGuardedDownload(`${origin}/hop`, options());

    expect(download.status).toBe(200);
    expect(download.finalUrl).toBe(`${origin}/video.mp4`);
    download.abort();
  });

  it('gives up after too many redirects', async () => {
    await expect(openGuardedDownload(`${origin}/loop`, options({ maxRedirects: 2 }))).rejects.toMatchObject({
      kind: 'unavailable',
      message: 'Link redirected too many times'
    });
  });

  it('checks every redirect hop again before following it', async () => {
    const toCredentials = openGuardedDownload(`${origin}/to-credentials`, options());

    await expect(toCredentials).rejects.toBeInstanceOf(OutboundDownloadError);
    await expect(toCredentials).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('reports a redirect to an address that is not valid', async () => {
    await expect(openGuardedDownload(`${origin}/to-bad-address`, options())).rejects.toMatchObject({
      kind: 'unavailable'
    });
  });

  it('drops a redirect body instead of reading it', async () => {
    const download = await openGuardedDownload(`${origin}/endless-hop`, options());

    expect(await readBody(download.body)).toBe('video-bytes');
    await vi.waitFor(() => expect(closedRedirects).toContain('/endless-hop'));
  });

  it('counts every redirect against one opening deadline', async () => {
    await expect(
      openGuardedDownload(`${origin}/slow-loop`, options({ openTimeoutMs: 150, maxRedirects: 50 }))
    ).rejects.toMatchObject({ kind: 'unavailable', message: 'Link did not answer in time' });
  });

  it('refuses private addresses, plain http and odd ports on the cloud policy', async () => {
    const cloud = options({ policy: { allowPrivateNetworks: false } });

    await expect(openGuardedDownload('https://127.0.0.1/video.mp4', cloud)).rejects.toMatchObject({ kind: 'blocked' });
    await expect(openGuardedDownload('https://10.0.0.8/video.mp4', cloud)).rejects.toMatchObject({ kind: 'blocked' });
    await expect(openGuardedDownload('https://localhost/video.mp4', cloud)).rejects.toMatchObject({ kind: 'blocked' });
    await expect(openGuardedDownload('http://example.com/video.mp4', cloud)).rejects.toMatchObject({ kind: 'invalid' });
    await expect(openGuardedDownload('https://example.com:8443/video.mp4', cloud)).rejects.toMatchObject({
      kind: 'invalid'
    });
    await expect(openGuardedDownload('https://user:pass@example.com/video.mp4', cloud)).rejects.toMatchObject({
      kind: 'invalid'
    });
    await expect(openGuardedDownload('not a url', cloud)).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('times out when the server never answers', async () => {
    await expect(
      openGuardedDownload(`${origin}/slow`, options({ openTimeoutMs: 100, idleTimeoutMs: 5_000 }))
    ).rejects.toMatchObject({ kind: 'unavailable', message: 'Link did not answer in time' });
  });
});

describe('reading a body', () => {
  it('fails when the source goes silent', async () => {
    const download = await openGuardedDownload(`${origin}/stalls`, options({ idleTimeoutMs: 100 }));

    await expect(readBody(download.body)).rejects.toMatchObject({
      kind: 'unavailable',
      message: 'Link stopped sending data'
    });
  });

  it('does not count time its reader spent paused as silence', async () => {
    const download = await openGuardedDownload(`${origin}/large`, options({ idleTimeoutMs: 80 }));
    let received = 0;
    let hasPaused = false;
    const slowSink = new Writable({
      highWaterMark: 1,
      write: (chunk: Buffer, _encoding, callback) => {
        received += chunk.length;
        if (hasPaused) return callback();

        hasPaused = true;
        setTimeout(callback, 400);
      }
    });

    await pipeline(download.body, slowSink);

    expect(received).toBe(4 * 1024 * 1024);
  });

  it('reports a dropped connection as unavailable and keeps deliberate errors', async () => {
    const download = await openGuardedDownload(`${origin}/drops`, options());
    const dropped = await readBody(download.body).catch((error: Error) => error);

    expect(toBodyReadError(dropped as Error, 'The link')).toMatchObject({
      kind: 'unavailable',
      message: 'The link closed the connection before the file finished'
    });

    const tooLarge = new OutboundDownloadError('too_large', 'big');
    expect(toBodyReadError(tooLarge, 'The link')).toBe(tooLarge);
  });
});

describe('ByteLimitStream', () => {
  it('passes bytes through up to the limit and counts them', async () => {
    const limiter = new ByteLimitStream(10, 'The video');
    const sink = new Writable({ write: (_chunk, _encoding, callback) => callback() });

    limiter.end(Buffer.from('0123456789'));
    await pipeline(limiter, sink);

    expect(limiter.bytes).toBe(10);
  });

  it('fails with too_large once the limit is passed', async () => {
    const limiter = new ByteLimitStream(4, 'The video');
    const sink = new Writable({ write: (_chunk, _encoding, callback) => callback() });

    limiter.end(Buffer.from('0123456789'));

    await expect(pipeline(limiter, sink)).rejects.toMatchObject({
      kind: 'too_large',
      message: 'The video is larger than the maximum file size'
    });
  });
});

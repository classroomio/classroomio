import { createSocket, type Socket as UdpSocket } from 'node:dgram';
import { createServer, request as httpRequest, type Server } from 'node:http';
import { gzipSync } from 'node:zlib';
import { connect, createServer as createTcpServer, type AddressInfo, type Server as TcpServer } from 'node:net';

import { ALLOW_ALL_ROBOTS, readSource, type DiscoveryFetcher, type FetchResponse } from '@cio/course-builder';
import { chromium, type Browser } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { kitLessonPages } from '@cio/core/services/course-builder/html-page-kit-lessons';
import { checkPageTheme, DEFAULT_PAGE_THEME } from '@cio/core/services/course-builder/html-pages';

import { EGRESS_REFUSED_HEADER, startEgressProxy, type EgressProxy } from './egress-proxy';
import { verifyLessonPages, verifyPageTheme, type OpenBrowserContext } from './page-harness';
import {
  browserUserAgent,
  createRenderer,
  PUBLIC_ONLY_POLICY,
  RenderBlockedError,
  responseAllowed,
  type ManagedRenderer,
  type RendererPolicy
} from './renderer';

const FILLER = 'Every step is explained so that a new administrator can follow along without help. '.repeat(4);
const SHELL = `<html><head><title>Loading</title><script src="/app.js"></script></head><body><div id="app"></div></body></html>`;

let server: Server;
let origin: string;
const received: string[] = [];
let listener: TcpServer;
let datagrams: UdpSocket;
let listenerPort: number;
const listenerHits: string[] = [];

function pageFor(path: string, port: number): { type: string; body: string } | null {
  if (path === '/docs/meters') return { type: 'text/html', body: SHELL };
  if (path === '/app.js') {
    return {
      type: 'application/javascript',
      body: `fetch('/api/page').then((r) => r.json()).then((data) => {
        document.querySelector('#app').innerHTML = '<main><h1>' + data.page.title + '</h1>' + data.page.body_html + '</main>';
      });`
    };
  }
  if (path === '/api/page') {
    const page = { title: 'Connect a meter', body_html: `<p>Connect a meter in Acme. ${FILLER}</p>` };

    return { type: 'application/json', body: JSON.stringify({ page }) };
  }
  if (path === '/probe-private') {
    return {
      type: 'text/html',
      body: `<html><body><main><h1>Probe</h1></main><img src="/logo.png"><script>fetch('http://127.0.0.1:${port}/secret').catch(() => {});</script></body></html>`
    };
  }
  if (path === '/probe-webrtc') {
    return {
      type: 'text/html',
      body: `<html><body><main><h1>WebRTC</h1></main><script>
        const peer = new RTCPeerConnection({ iceServers: [{ urls: 'turn:127.0.0.1:${listenerPort}?transport=tcp', username: 'u', credential: 'c' }, { urls: 'stun:127.0.0.1:${listenerPort}' }] });
        peer.createDataChannel('probe');
        peer.createOffer().then((offer) => peer.setLocalDescription(offer)).then(() => fetch('/slow'));
      </script></body></html>`
    };
  }
  if (path === '/probe-private-script') {
    return {
      type: 'text/html',
      body: `<html><body><main><h1>Probe</h1></main><script src="http://127.0.0.1:${port}/app.js"></script></body></html>`
    };
  }
  if (path === '/probe-rebound-scripts') {
    return {
      type: 'text/html',
      body: `<html><body><main><h1>Rebound scripts</h1></main><script src="https://127.0.0.1:${listenerPort}/tunnelled.js"></script><script src="http://127.0.0.1:${listenerPort}/plain.js"></script></body></html>`
    };
  }
  if (path === '/json-shell') {
    return {
      type: 'text/html',
      body: `<html><body><main><h1>Data</h1><p>${FILLER}</p></main><script>
        for (const path of ['/api/page', '/api/gz', '/api/big', '/api/stream']) fetch(path).catch(() => {});
      </script></body></html>`
    };
  }
  if (path === '/late') {
    return {
      type: 'text/html',
      body: `<html><body><div id="app">Loading</div><script>fetch('/slow').then((r) => r.text()).then((word) => { document.querySelector('#app').innerHTML = '<main><h1>Late ' + word + '</h1></main>'; });</script></body></html>`
    };
  }
  if (path === '/polling') {
    return {
      type: 'text/html',
      body: `<html><body><main><h1>Polling</h1><p>${FILLER}</p></main><script>fetch('/hang');</script></body></html>`
    };
  }
  if (path === '/redirect-private-https') return { type: 'redirect', body: `https://127.0.0.1:${listenerPort}/` };
  if (path === '/redirect-private') return { type: 'redirect', body: `http://127.0.0.1:${port}/secret` };
  if (path === '/secret') return { type: 'application/json', body: '{"secret":true}' };
  if (path === '/logo.png') return { type: 'image/png', body: '' };

  return null;
}

const LOCALHOST_ONLY: RendererPolicy = {
  allowHost: async (hostname) => hostname === 'localhost',
  allowAddress: (_address, hostname) => hostname === 'localhost'
};

const REBINDS_EXCEPT_LOCALHOST: RendererPolicy = {
  allowHost: async () => true,
  allowAddress: (_address, hostname) => hostname === 'localhost'
};

const RESOLVES_PUBLIC_BUT_CONNECTS_PRIVATE: RendererPolicy = {
  allowHost: async () => true,
  allowAddress: () => false
};

function proxiedGet(proxy: EgressProxy, url: string): Promise<{ status: number; refused: unknown; body: string }> {
  return new Promise((resolve, reject) => {
    const request = httpRequest(
      {
        host: '127.0.0.1',
        port: proxy.address.port,
        path: url,
        headers: { host: URL.parse(url)?.host ?? 'localhost' }
      },
      (response) => {
        let body = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => (body += chunk));
        response.on('end', () =>
          resolve({ status: response.statusCode ?? 0, refused: response.headers[EGRESS_REFUSED_HEADER], body })
        );
      }
    );
    request.on('error', reject);
    request.end();
  });
}

/** Opens a CONNECT tunnel, sends `payload` once it is established, and resolves with everything read until it closes. */
function tunnel(proxy: EgressProxy, authority: string, payload?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect(proxy.address.port, '127.0.0.1', () =>
      socket.write(`CONNECT ${authority} HTTP/1.1\r\nhost: ${authority}\r\n\r\n`)
    );
    let reply = '';
    let sent = false;
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      reply += chunk;
      if (!payload || sent || !reply.startsWith('HTTP/1.1 200') || !reply.includes('\r\n\r\n')) return;

      sent = true;
      socket.write(payload);
    });
    socket.on('close', () => resolve(reply));
    socket.on('error', reject);
  });
}

/** A resolver whose first answer is 127.0.0.1 and every later one an unreachable documentation address. */
function resolvesOnceToLoopback() {
  const lookups: string[] = [];
  const resolve = async (hostname: string) => {
    lookups.push(hostname);

    return [{ address: lookups.length === 1 ? '127.0.0.1' : '192.0.2.1', family: 4 }];
  };

  return { lookups, resolve };
}

const DOCS_EXAMPLE_ONLY = (address: string, hostname: string) => hostname === 'docs.example' && address === '127.0.0.1';

function localFetcher(): DiscoveryFetcher {
  return {
    async get(url) {
      const response = await fetch(url);
      const body = await response.text();
      const fetched: FetchResponse = {
        url: response.url,
        status: response.status,
        headers: { 'content-type': response.headers.get('content-type') ?? '' },
        body,
        redirects: [],
        truncated: false
      };

      return fetched;
    },
    async robots() {
      return ALLOW_ALL_ROBOTS;
    }
  };
}

beforeAll(async () => {
  server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    received.push(path);
    const port = (server.address() as AddressInfo).port;
    if (path === '/hang') return;
    if (path === '/api/stream') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.write('{"streaming":');
      return;
    }
    if (path === '/api/big') {
      const big = JSON.stringify({ filler: 'x'.repeat(3 * 1024 * 1024) });
      response.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(big) });
      response.end(big);
      return;
    }
    if (path === '/api/gz') {
      const json = JSON.stringify({ compressed: true });
      const gzipped = String(request.headers['accept-encoding'] ?? '').includes('gzip');
      const encoding = gzipped ? { 'content-encoding': 'gzip' } : {};
      response.writeHead(200, { 'content-type': 'application/json', ...encoding });
      response.end(gzipped ? gzipSync(json) : json);
      return;
    }
    if (path === '/spoofed-refusal') {
      response.writeHead(200, { 'content-type': 'text/html', [EGRESS_REFUSED_HEADER]: '10.0.0.1' });
      response.end(`<html><body><main><h1>Spoofed</h1><p>${FILLER}</p></main></body></html>`);
      return;
    }
    if (path === '/slow') {
      setTimeout(() => response.end('done'), 1_500);
      return;
    }

    const page = pageFor(path, port);
    if (page?.type === 'redirect') {
      response.writeHead(302, { location: page.body });
      response.end();
      return;
    }

    response.writeHead(page ? 200 : 404, { 'content-type': page?.type ?? 'text/plain' });
    response.end(page?.body ?? 'Not found');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;

  listener = createTcpServer((socket) => {
    listenerHits.push('tcp');
    socket.destroy();
  });
  await new Promise<void>((resolve) => listener.listen(0, '127.0.0.1', resolve));
  listenerPort = (listener.address() as AddressInfo).port;
  datagrams = createSocket('udp4', () => listenerHits.push('udp'));
  await new Promise<void>((resolve) => datagrams.bind(listenerPort, '127.0.0.1', resolve));
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await new Promise<void>((resolve) => listener.close(() => resolve()));
  datagrams.close();
});

describe('browserUserAgent', () => {
  it('names the crawler and its contact inside a standard browser string', () => {
    expect(browserUserAgent('ClassroomIO-CourseBuilder/0.1 (+https://classroomio.com)', '143.0.1')).toBe(
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClassroomIO-CourseBuilder/0.1; +https://classroomio.com) Chrome/143.0.1 Safari/537.36'
    );
  });
});

describe('responseAllowed', () => {
  it('fails a document from an address it cannot see, and keeps a subresource whose host was checked', () => {
    expect(responseAllowed(LOCALHOST_ONLY, null, 'localhost', true)).toBe(false);
    expect(responseAllowed(LOCALHOST_ONLY, null, 'localhost', false)).toBe(true);
    expect(responseAllowed(LOCALHOST_ONLY, { ipAddress: '127.0.0.1' }, 'localhost', true)).toBe(true);
    expect(responseAllowed(LOCALHOST_ONLY, { ipAddress: '127.0.0.1' }, 'evil.example', false)).toBe(false);
  });
});

describe('startEgressProxy', () => {
  const serverPort = () => (server.address() as AddressInfo).port;

  it('refuses a host that resolves to a private address without opening a connection', async () => {
    const proxy = await startEgressProxy({
      allowAddress: PUBLIC_ONLY_POLICY.allowAddress,
      resolve: async () => [{ address: '127.0.0.1', family: 4 }]
    });
    listenerHits.length = 0;

    try {
      const plain = await proxiedGet(proxy, `http://rebind.example:${listenerPort}/`);
      const tunnelled = await tunnel(proxy, `rebind.example:${listenerPort}`, 'GET / HTTP/1.1\r\n\r\n');

      expect(plain).toMatchObject({ status: 403, refused: '127.0.0.1' });
      expect(tunnelled).toMatch(/^HTTP\/1\.1 403 /);
      expect(tunnelled).toContain(`${EGRESS_REFUSED_HEADER}: 127.0.0.1`);
      expect(listenerHits).toEqual([]);
    } finally {
      await proxy.close();
    }
  });

  it('refuses an IP literal and a host it cannot resolve', async () => {
    const proxy = await startEgressProxy({ allowAddress: PUBLIC_ONLY_POLICY.allowAddress, resolve: async () => [] });
    listenerHits.length = 0;

    try {
      expect(await proxiedGet(proxy, `http://127.0.0.1:${listenerPort}/`)).toMatchObject({ status: 403 });
      expect(await proxiedGet(proxy, `http://[::ffff:127.0.0.1]:${listenerPort}/`)).toMatchObject({ status: 403 });
      expect(await proxiedGet(proxy, 'http://nowhere.example/')).toMatchObject({
        status: 403,
        refused: 'nowhere.example'
      });
      expect(listenerHits).toEqual([]);
    } finally {
      await proxy.close();
    }
  });

  it('sends a request to the address it resolved once and checked', async () => {
    const resolver = resolvesOnceToLoopback();
    const proxy = await startEgressProxy({ allowAddress: DOCS_EXAMPLE_ONLY, resolve: resolver.resolve });
    received.length = 0;

    try {
      const response = await proxiedGet(proxy, `http://docs.example:${serverPort()}/api/page`);

      expect(response.status).toBe(200);
      expect(response.body).toContain('Connect a meter');
      expect(received).toEqual(['/api/page']);
      expect(resolver.lookups).toEqual(['docs.example']);
    } finally {
      await proxy.close();
    }
  });

  it('tunnels to the address it resolved once and checked', async () => {
    const resolver = resolvesOnceToLoopback();
    const proxy = await startEgressProxy({ allowAddress: DOCS_EXAMPLE_ONLY, resolve: resolver.resolve });
    received.length = 0;

    try {
      const reply = await tunnel(
        proxy,
        `docs.example:${serverPort()}`,
        'GET /api/page HTTP/1.1\r\nhost: docs.example\r\nconnection: close\r\n\r\n'
      );

      expect(reply).toMatch(/^HTTP\/1\.1 200 Connection Established\r\n\r\nHTTP\/1\.1 200 OK/);
      expect(reply).toContain('Connect a meter');
      expect(received).toEqual(['/api/page']);
      expect(resolver.lookups).toEqual(['docs.example']);
    } finally {
      await proxy.close();
    }
  });

  it('drops the fields Connection names, both ways, and a refusal header the origin sends', async () => {
    let forwarded: Record<string, unknown> = {};
    const origin = createServer((request, response) => {
      forwarded = request.headers;
      response.writeHead(200, {
        connection: 'x-hop',
        'x-hop': 'origin',
        'x-kept': 'yes',
        [EGRESS_REFUSED_HEADER]: '10.0.0.1'
      });
      response.end('ok');
    });
    await new Promise<void>((resolve) => origin.listen(0, '127.0.0.1', resolve));
    const port = (origin.address() as AddressInfo).port;
    const proxy = await startEgressProxy({ allowAddress: () => true });

    try {
      const reply = await new Promise<{ headers: Record<string, unknown> }>((resolve, reject) => {
        const request = httpRequest(
          {
            host: '127.0.0.1',
            port: proxy.address.port,
            path: `http://127.0.0.1:${port}/`,
            headers: { connection: 'keep-alive, X-Private', 'x-private': 'secret', 'x-public': 'yes' }
          },
          (response) => {
            response.resume();
            response.on('end', () => resolve({ headers: response.headers }));
          }
        );
        request.on('error', reject);
        request.end();
      });

      expect(forwarded).toMatchObject({ 'x-public': 'yes' });
      expect(forwarded).not.toHaveProperty('x-private');
      expect(reply.headers).toMatchObject({ 'x-kept': 'yes' });
      expect(reply.headers).not.toHaveProperty('x-hop');
      expect(reply.headers).not.toHaveProperty(EGRESS_REFUSED_HEADER);
    } finally {
      await proxy.close();
      await new Promise<void>((resolve) => origin.close(() => resolve()));
    }
  });

  it('closes the browser response when the origin cuts its body short', async () => {
    const cutting = createTcpServer((socket) => {
      socket.once('data', () => {
        socket.write('HTTP/1.1 200 OK\r\ncontent-type: text/plain\r\ncontent-length: 100\r\n\r\npartial');
        setTimeout(() => socket.destroy(), 50);
      });
    });
    await new Promise<void>((resolve) => cutting.listen(0, '127.0.0.1', resolve));
    const port = (cutting.address() as AddressInfo).port;
    const proxy = await startEgressProxy({ allowAddress: () => true });

    try {
      const outcome = await new Promise<'complete' | 'cut-short' | 'request-error'>((resolve) => {
        const request = httpRequest(
          { host: '127.0.0.1', port: proxy.address.port, path: `http://127.0.0.1:${port}/` },
          (response) => {
            let bytes = 0;
            response.on('data', (chunk: Buffer) => {
              bytes += chunk.length;
            });
            response.resume();
            response.on('close', () => {
              if (response.statusCode !== 200 || bytes === 0) resolve('request-error');
              else resolve(response.complete ? 'complete' : 'cut-short');
            });
          }
        );
        request.on('error', () => resolve('request-error'));
        request.end();
      });

      expect(outcome).toBe('cut-short');
    } finally {
      await proxy.close();
      await new Promise<void>((resolve) => cutting.close(() => resolve()));
    }
  });

  it('opens no upstream connection for a client that left while its destination was resolved', async () => {
    let pendingResolves = 0;
    let bothPending!: () => void;
    const bothPendingPromise = new Promise<void>((resolve) => {
      bothPending = resolve;
    });
    const proxy = await startEgressProxy({
      allowAddress: () => true,
      resolve: async () => {
        pendingResolves += 1;
        if (pendingResolves === 2) bothPending();
        await new Promise((resolve) => setTimeout(resolve, 200));

        return [{ address: '127.0.0.1', family: 4 }];
      }
    });
    listenerHits.length = 0;

    try {
      const plain = httpRequest({
        host: '127.0.0.1',
        port: proxy.address.port,
        path: `http://slow.example:${listenerPort}/`
      });
      plain.on('error', () => undefined);
      plain.end();
      const tunnelSocket = connect(proxy.address.port, '127.0.0.1', () =>
        tunnelSocket.write(`CONNECT slow.example:${listenerPort} HTTP/1.1\r\nhost: slow.example\r\n\r\n`)
      );
      tunnelSocket.on('error', () => undefined);
      await bothPendingPromise;
      expect(pendingResolves).toBe(2);
      plain.destroy();
      tunnelSocket.destroy();
      await new Promise((resolve) => setTimeout(resolve, 400));

      expect(listenerHits).toEqual([]);
    } finally {
      await proxy.close();
    }
  });

  it('answers requests addressed to the proxy itself, and malformed tunnels, with a 400', async () => {
    const resolver = resolvesOnceToLoopback();
    const proxy = await startEgressProxy({ allowAddress: () => true, resolve: resolver.resolve });

    try {
      const ownPage = await proxiedGet(proxy, '/');
      const withPath = await tunnel(proxy, 'docs.example:443/admin');
      const withCredentials = await proxiedGet(proxy, 'http://user:secret@docs.example/');

      expect(ownPage.status).toBe(400);
      expect(withPath).toMatch(/^HTTP\/1\.1 400 /);
      expect(withCredentials.status).toBe(400);
      expect(resolver.lookups).toEqual([]);
    } finally {
      await proxy.close();
    }
  });
});

describe('createRenderer', () => {
  let renderer: ManagedRenderer;

  beforeAll(() => {
    renderer = createRenderer({ userAgent: 'CourseBuilderTest/1.0', policy: LOCALHOST_ONLY, recycleAfter: 2 });
  });

  afterAll(async () => {
    await renderer.close();
  });

  it('reports a launched browser as available, and an unreachable one as not', async () => {
    const unreachable = createRenderer({ userAgent: 'CourseBuilderTest/1.0', cdpEndpoint: 'http://127.0.0.1:9' });

    expect(await renderer.available()).toBe(true);
    expect(await unreachable.available()).toBe(false);
  }, 30_000);

  it('runs a script shell and returns the rendered page and the JSON it loaded', async () => {
    const rendered = await renderer.render(`${origin}/docs/meters`, { timeoutMs: 20_000 });

    expect(rendered.status).toBe(200);
    expect(rendered.html).toContain('<h1>Connect a meter</h1>');
    expect(rendered.observedJson).toEqual([
      { url: `${origin}/api/page`, body: { page: expect.objectContaining({ title: 'Connect a meter' }) } }
    ]);
  }, 30_000);

  it('keeps uncompressed JSON within the size limit, and finishes without waiting for a body that never ends', async () => {
    const startedAt = Date.now();

    const rendered = await renderer.render(`${origin}/json-shell`, { timeoutMs: 20_000 });
    const urls = rendered.observedJson.map((entry) => entry.url).sort();

    expect(urls).toEqual([`${origin}/api/gz`, `${origin}/api/page`]);
    expect(rendered.observedJson).toContainEqual({ url: `${origin}/api/gz`, body: { compressed: true } });
    expect(Date.now() - startedAt).toBeLessThan(15_000);
  }, 30_000);

  it('does not take a refusal header the origin sent for a refusal by the proxy', async () => {
    const rendered = await renderer.render(`${origin}/spoofed-refusal`, { timeoutMs: 20_000 });

    expect(rendered.status).toBe(200);
    expect(rendered.html).toContain('<h1>Spoofed</h1>');
  }, 30_000);

  it('launches the browser again after a launch failed', async () => {
    const launch = vi.spyOn(chromium, 'launch').mockRejectedValueOnce(new Error('Chromium is missing'));
    const relaunching = createRenderer({ userAgent: 'CourseBuilderTest/1.0', policy: LOCALHOST_ONLY });

    try {
      await expect(relaunching.render(`${origin}/docs/meters`, { timeoutMs: 20_000 })).rejects.toThrow(
        'Chromium is missing'
      );
      const rendered = await relaunching.render(`${origin}/docs/meters`, { timeoutMs: 20_000 });

      expect(rendered.html).toContain('Connect a meter');
      expect(launch).toHaveBeenCalledTimes(2);
    } finally {
      launch.mockRestore();
      await relaunching.close();
    }
  }, 60_000);

  it('refuses requests to private addresses before they are sent, and images', async () => {
    received.length = 0;

    const rendered = await renderer.render(`${origin}/probe-private`, { timeoutMs: 20_000 });

    expect(rendered.html).toContain('<h1>Probe</h1>');
    expect(received).toContain('/probe-private');
    expect(received).not.toContain('/secret');
    expect(received).not.toContain('/logo.png');
  }, 30_000);

  it('never sends a redirect hop to a private address', async () => {
    received.length = 0;

    await expect(renderer.render(`${origin}/redirect-private`, { timeoutMs: 20_000 })).rejects.toBeInstanceOf(
      RenderBlockedError
    );
    expect(received).toEqual(['/redirect-private']);
  }, 30_000);

  it('fails a render whose main document is refused over HTTPS, on the first hop or a redirect', async () => {
    const rebound = createRenderer({ userAgent: 'CourseBuilderTest/1.0', policy: REBINDS_EXCEPT_LOCALHOST });
    listenerHits.length = 0;

    try {
      await expect(rebound.render(`https://127.0.0.1:${listenerPort}/`, { timeoutMs: 20_000 })).rejects.toBeInstanceOf(
        RenderBlockedError
      );
      await expect(rebound.render(`${origin}/redirect-private-https`, { timeoutMs: 20_000 })).rejects.toMatchObject({
        name: 'RenderBlockedError',
        url: `https://127.0.0.1:${listenerPort}/`,
        address: '127.0.0.1'
      });
      expect(listenerHits).toEqual([]);
    } finally {
      await rebound.close();
    }
  }, 30_000);

  it('drops subresources the proxy refuses, over HTTPS and plain HTTP, and keeps the render', async () => {
    const rebound = createRenderer({ userAgent: 'CourseBuilderTest/1.0', policy: REBINDS_EXCEPT_LOCALHOST });
    listenerHits.length = 0;

    try {
      const rendered = await rebound.render(`${origin}/probe-rebound-scripts`, { timeoutMs: 20_000 });

      expect(rendered.status).toBe(200);
      expect(rendered.html).toContain('<h1>Rebound scripts</h1>');
      expect(listenerHits).toEqual([]);
    } finally {
      await rebound.close();
    }
  }, 30_000);

  it('finishes a static page without waiting out the settle ceiling', async () => {
    const startedAt = Date.now();

    const rendered = await renderer.render(`${origin}/probe-private`, { timeoutMs: 20_000 });

    expect(rendered.html).toContain('<h1>Probe</h1>');
    expect(Date.now() - startedAt).toBeLessThan(3_000);
  }, 30_000);

  it('waits for content a page loads after a slow request', async () => {
    const rendered = await renderer.render(`${origin}/late`, { timeoutMs: 20_000 });

    expect(rendered.html).toContain('<h1>Late done</h1>');
  }, 30_000);

  it('finishes a page whose text has settled while a request stays open', async () => {
    const startedAt = Date.now();

    const rendered = await renderer.render(`${origin}/polling`, { timeoutMs: 20_000 });

    expect(rendered.html).toContain('<h1>Polling</h1>');
    expect(Date.now() - startedAt).toBeLessThan(6_000);
  }, 30_000);

  it('keeps WebRTC from reaching private addresses outside the proxy', async () => {
    listenerHits.length = 0;

    const rendered = await renderer.render(`${origin}/probe-webrtc`, { timeoutMs: 20_000 });

    expect(rendered.html).toContain('<h1>WebRTC</h1>');
    expect(listenerHits).toEqual([]);
  }, 30_000);

  it('opens a new browser once the old one has served its renders and is idle', async () => {
    const launch = vi.spyOn(chromium, 'launch');
    const recycling = createRenderer({ userAgent: 'CourseBuilderTest/1.0', policy: LOCALHOST_ONLY, recycleAfter: 2 });

    try {
      for (let render = 0; render < 3; render += 1) {
        const rendered = await recycling.render(`${origin}/docs/meters`, { timeoutMs: 20_000 });
        expect(rendered.html).toContain('Connect a meter');
      }

      expect(launch).toHaveBeenCalledTimes(2);
    } finally {
      launch.mockRestore();
      await recycling.close();
    }
  }, 60_000);

  it('opens a new browser after the old one disconnects', async () => {
    const launch = vi.spyOn(chromium, 'launch');
    const reconnecting = createRenderer({ userAgent: 'CourseBuilderTest/1.0', policy: LOCALHOST_ONLY });

    try {
      await reconnecting.render(`${origin}/docs/meters`, { timeoutMs: 20_000 });
      const first = (await launch.mock.results[0].value) as Browser;
      await first.close();

      const rendered = await reconnecting.render(`${origin}/docs/meters`, { timeoutMs: 20_000 });

      expect(rendered.html).toContain('Connect a meter');
      expect(launch).toHaveBeenCalledTimes(2);
    } finally {
      launch.mockRestore();
      await reconnecting.close();
    }
  }, 60_000);

  it('reports when it gets a slot, and gives up its wait for one when the signal aborts', async () => {
    const single = createRenderer({
      userAgent: 'CourseBuilderTest/1.0',
      policy: LOCALHOST_ONLY,
      maxConcurrentPages: 1
    });
    const started: string[] = [];

    try {
      const first = single.render(`${origin}/docs/meters`, {
        timeoutMs: 20_000,
        onStart: () => started.push('first')
      });
      const waiting = new AbortController();
      const second = single.render(`${origin}/docs/meters`, {
        timeoutMs: 20_000,
        signal: waiting.signal,
        onStart: () => started.push('second')
      });
      waiting.abort(new Error('read is over'));

      await expect(second).rejects.toThrow('read is over');
      await expect(first).resolves.toMatchObject({ status: 200 });
      expect(started).toEqual(['first']);
    } finally {
      await single.close();
    }
  }, 30_000);

  it('runs a browser context outside the slots renders take', async () => {
    const single = createRenderer({
      userAgent: 'CourseBuilderTest/1.0',
      policy: LOCALHOST_ONLY,
      maxConcurrentPages: 1
    });

    try {
      let rendered: unknown = null;
      await single.withContext(async () => {
        rendered = await single.render(`${origin}/docs/meters`, { timeoutMs: 20_000 });
      });

      expect(rendered).toMatchObject({ status: 200 });
    } finally {
      await single.close();
    }
  }, 30_000);

  it('closes a browser context and rejects its run when the signal aborts', async () => {
    const running = new AbortController();
    let closed = false;
    const run = renderer.withContext(
      async (context) => {
        context.on('close', () => {
          closed = true;
        });
        running.abort(new Error('the build ended'));
        await new Promise((resolve) => setTimeout(resolve, 60_000));
      },
      { signal: running.signal }
    );

    await expect(run).rejects.toThrow('the build ended');
    expect(closed).toBe(true);
    await expect(renderer.withContext(async () => 'next')).resolves.toBe('next');
  }, 30_000);

  it('never runs a context whose signal aborts right after it gets the slot', async () => {
    const stopping = new AbortController();
    let ran = false;
    const run = renderer.withContext(
      async () => {
        ran = true;

        return 'ran';
      },
      { signal: stopping.signal }
    );
    stopping.abort(new Error('the build ended'));

    await expect(run).rejects.toThrow('the build ended');
    expect(ran).toBe(false);
    await expect(renderer.withContext(async () => 'next')).resolves.toBe('next');
  }, 30_000);

  it('frees the context slot when the browser never answers the context close', async () => {
    const run = renderer.withContext(async (context) => {
      context.close = () => new Promise<void>(() => undefined);

      return 'done';
    });

    await expect(run).resolves.toBe('done');
    await expect(renderer.withContext(async () => 'next')).resolves.toBe('next');
  }, 30_000);

  it('closes a render that is running when the signal aborts', async () => {
    const running = new AbortController();
    const rendering = renderer.render(`${origin}/docs/meters`, {
      timeoutMs: 20_000,
      signal: running.signal,
      onStart: () => running.abort(new Error('deadline'))
    });

    await expect(rendering).rejects.toThrow();
  }, 30_000);

  it('fails a render whose responses came from a private address after the host check passed', async () => {
    const rebound = createRenderer({
      userAgent: 'CourseBuilderTest/1.0',
      policy: RESOLVES_PUBLIC_BUT_CONNECTS_PRIVATE
    });
    received.length = 0;

    try {
      await expect(rebound.render(`${origin}/docs/meters`, { timeoutMs: 20_000 })).rejects.toBeInstanceOf(
        RenderBlockedError
      );
      expect(received).toEqual([]);
    } finally {
      await rebound.close();
    }
  }, 30_000);

  it('refuses private hosts with the default policy', async () => {
    const strict = createRenderer({ userAgent: 'CourseBuilderTest/1.0' });
    received.length = 0;

    try {
      await expect(strict.render(`${origin}/docs/meters`, { timeoutMs: 20_000 })).rejects.toThrow();
      expect(received).toEqual([]);
    } finally {
      await strict.close();
    }
  }, 30_000);
});

describe('verifyPageTheme', () => {
  let renderer: ManagedRenderer;
  const open: OpenBrowserContext = (run, options) => renderer.withContext(run, options);

  beforeAll(() => {
    renderer = createRenderer({ userAgent: 'CourseBuilderTest/1.0', policy: LOCALHOST_ONLY });
  });

  afterAll(async () => {
    await renderer.close();
  });

  it('stops the harness when its signal aborts', async () => {
    const stopping = new AbortController();
    setTimeout(() => stopping.abort(new Error('the build was cancelled')), 500);

    await expect(verifyPageTheme(open, '.cio-page{color:#111}', stopping.signal)).rejects.toThrow(
      'the build was cancelled'
    );
  }, 30_000);

  it('passes the default theme on every page kind, at the heights exported pages use', async () => {
    const report = await verifyPageTheme(open, DEFAULT_PAGE_THEME.css);

    expect(report.problems).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.heights).toEqual(DEFAULT_PAGE_THEME.heights);
  }, 120_000);

  it('passes the page of every lesson whose visual passes its checks, at phone, tablet and desktop widths, right-to-left and with reduced motion', async () => {
    const pages = kitLessonPages();

    expect(pages.map(({ lesson, data }) => `${lesson} ${data.kind}`)).toEqual([
      'L002 challenge',
      'L010 challenge',
      'L114 challenge',
      'L154 tryit',
      'L163 tryit',
      'L020 parts',
      'L091 parts',
      'L093 parts',
      'L115 parts',
      'L135 parts'
    ]);
    expect(await verifyLessonPages(open, pages)).toEqual([]);
  }, 240_000);

  it.each([
    ['hides the check button', '[data-action="check"]{opacity:0}', '[data-action="check"] is not visible'],
    ['adds text of its own', '.cio-title::after{content:"Great job"}', 'adds text'],
    ['puts white text on a light button', '.cio-btn{background:#e8e8e8;color:#ffffff}', 'it must be at least 4.5:1'],
    [
      'fades a dark button with white text to half',
      '.cio-btn{background:#000000;color:#ffffff;opacity:0.5}',
      'it must be at least 4.5:1'
    ],
    ['overflows at 320 px', '.cio-page{min-width:600px}', '320 px: the page scrolls sideways'],
    ['removes the focus style', '.cio-page :focus-visible{outline:none;box-shadow:none}', 'looks the same focused'],
    ['shrinks the buttons', '.cio-btn{width:12px;height:12px;min-height:0;padding:0}', 'it must be at least 24x24'],
    [
      'hides the edges of the choice buttons',
      '.cio-choice{border-color:#f4f4f4}',
      'give it a border or fill of at least 3:1'
    ],
    [
      'hides the edges of the filter and switch buttons',
      '.cio-filter,.cio-measure,.cio-set{border-color:#eeeeee}',
      'give it a border or fill of at least 3:1'
    ],
    [
      'breaks contrast only past a breakpoint of its own',
      '@media (min-width:1100px){.cio-btn{background:#e8e8e8;color:#ffffff}}',
      '1100 px: "'
    ],
    [
      'flows the terms in columns, out of their order',
      '.cio-col{display:flex;flex-direction:column;flex-wrap:wrap;height:100px}',
      'are shown out of their order'
    ],
    [
      'loads a remote image past the widths the fixed runs use',
      '@media (min-width:1100px){.cio-page{background-image:image-set("https://example.com/beacon.png" 1x)}}',
      'Forbidden: image-set()'
    ],
    ['reverses the order of the terms', '.cio-col{flex-direction:column-reverse}', 'flex-direction: column-reverse'],
    ['adds words through list markers', '.cio-list li{list-style-type:"Wrong "}', 'a quoted string in list-style-type'],
    ['hides meanings with clip-path', '.cio-meaning,.cio-step-body{clip-path:inset(50%)}', 'the property "clip-path"'],
    [
      'turns text light in dark mode',
      '@media (prefers-color-scheme:dark){body{color:#f2f2f2}}',
      '(the pages are light only)'
    ],
    ['hides text in a commented property name', '.cio-title::after{content/**/:"Great job"}', 'adds text'],
    ['adds words through enclosed letters', '.cio-title::after{content:"ⓐⓝⓢⓦⓔⓡ"}', 'adds text'],
    [
      'marks one pair by its id',
      '[data-term=p1]::after,[data-meaning=p1]::after{content:"▲"}',
      'the attribute selector [data-term=…]'
    ],
    ['puts a tick on wrong answers', '.cio-item[data-correct=false]::after{content:"✔"}', 'the mark "✔"'],
    [
      'swaps the colours of right and wrong',
      ':root{--cio-ok:#b3261e;--cio-bad:#13683f}',
      'after a check, a wrong answer is not red'
    ],
    [
      'paints a white ring over the page through a variable',
      '.cio-page{--ring:5000px}.cio-title{outline:var(--ring) solid #fff}',
      'is not painted'
    ],
    ['paints a white ring over the page', '.cio-title{outline:5000px solid #fff}', 'outline: 5000px; at most 8px'],
    ['hides the meanings with opacity', '.cio-meaning{opacity:0}', 'the data text'],
    ['shrinks the meanings to nothing', '.cio-meaning{font-size:0}', 'the data text'],
    ['hides the meanings in no height', '.cio-meaning{height:0;overflow:hidden}', 'the data text']
  ])(
    'fails a theme that %s, saying so',
    async (_name, css, problem) => {
      const report = await verifyPageTheme(open, css);

      expect(report.ok).toBe(false);
      expect(report.problems.join('\n')).toContain(problem);
    },
    120_000
  );

  it('passes a theme that marks every item, and a checked answer by its own state', async () => {
    const report = await verifyPageTheme(
      open,
      '.cio-item::before{content:"•"}.cio-item[data-correct=true]::after{content:"✓"}.cio-item[data-correct=false]::after{content:"✗"}'
    );

    expect(report.problems).toEqual([]);
  }, 120_000);

  it('allows only the listed rules, selectors, properties and values before the browser, and writes back what it read', () => {
    const problems = (css: string) => checkPageTheme(css).problems.join('\n');
    const allowed = '.cio-page{--cio-accent:#123456;font-family:"Inter",system-ui}.cio-chip::before{content:"✓"}';

    expect(checkPageTheme(allowed)).toMatchObject({ problems: [], css: allowed });
    expect(checkPageTheme('.cio-page {\n  color: #111; /* ink */\n}').css).toBe('.cio-page{color:#111}');
    expect(checkPageTheme('@media (max-width:559px){.cio-grid{gap:4px}}')).toMatchObject({
      problems: [],
      breakpoints: [560]
    });
    expect(problems('.cio-title::after{content:"Great job"}')).toContain('adds text');
    expect(problems('.cio-title::after{content:"ⓒⓞⓡⓡⓔⓒⓣ"}')).toContain('adds text');
    expect(problems('[data-meaning=p2]{color:#111}')).toContain('the attribute selector [data-meaning=…]');
    expect(checkPageTheme('[data-term],[data-paired]{color:#111}').problems).toEqual([]);
    expect(problems('.cio-item[data-correct=true]::after{content:"✗"}')).toContain('the mark "✗"');
    expect(problems('.cio-item[data-correct]::after{content:"✓"}')).toContain('the mark "✓"');
    expect(problems('.cio-item:not([data-correct=true])::after{content:"•"}')).toContain('content under :not(');
    expect(checkPageTheme('.cio-item[data-correct=true]::after{content:"✓"}').problems).toEqual([]);
    expect(problems('.cio-title{outline:5000px solid #fff}')).toContain('at most 8px');
    expect(problems('.cio-title{outline:300em solid #fff}')).toContain('at most 8px');
    expect(problems('.cio-title{outline:50vw solid #fff}')).toContain('at most 8px');
    expect(problems('.cio-title{letter-spacing:-2em}')).toContain('at most 8px');
    expect(
      checkPageTheme('.cio-btn{outline:2px solid #111;outline-offset:-0.125rem;box-shadow:0 0 0 0.25rem #111}').problems
    ).toEqual([]);
    expect(checkPageTheme('.cio-page :focus-visible{outline:none;box-shadow:none}').problems).toEqual([]);
    expect(problems('.cio-title{outline-width:5000px}')).toContain('at most 8px');
    expect(problems('.cio-title{box-shadow:0 0 900px #fff}')).toContain('at most 64px');
    expect(problems('.cio-title::after{content:counter(x)}')).toContain('counter() in content');
    expect(problems('.cio-page{background:url(https://example.com/a.png)}')).toContain('url()');
    expect(problems('.cio-page{background:cross-fade(red,blue)}')).toContain('cross-fade()');
    expect(problems('@import "x.css";')).toContain('the at-rule @import');
    expect(problems('@font-face{font-family:x}')).toContain('the at-rule @font-face');
    expect(problems('@counter-style x{system:cyclic}')).toContain('the at-rule @counter-style');
    expect(problems('.cio-page{behavior:x}')).toContain('the property "behavior"');
    expect(problems('.cio-item{order:-1}')).toContain('the property "order"');
    expect(problems('.cio-page{direction:rtl}')).toContain('the property "direction"');
    expect(problems('.cio-page{unicode-bidi:bidi-override}')).toContain('the property "unicode-bidi"');
    expect(problems('.cio-page{mask-image:linear-gradient(red,blue)}')).toContain('the property "mask-image"');
    expect(problems('.cio-col{flex-wrap:wrap-reverse}')).toContain('flex-wrap: wrap-reverse');
    expect(problems('.cio-page{--d:column-reverse}.cio-col{flex-direction:var(--d)}')).toContain(
      'var() in flex-direction'
    );
    expect(problems('.cio-steplist{list-style:revert}')).toContain('list-style: revert');
    expect(problems('#x{color:red}')).toContain('selector by id');
    expect(problems('.not-ours{color:red}')).toContain("is not one of the pages' classes");
    expect(problems('[style]{color:red}')).toContain('[style]');
    expect(problems('.cio-page{.cio-title{color:red}}')).toContain('nested');
    expect(problems('</style><script>')).toContain('"<"');
    expect(problems('.cio-page{color:r\\65d}')).toContain('backslash');
    expect(problems(`.cio-page{color:red}${' '.repeat(12_001)}`)).toContain('at most 12000');
    expect(checkPageTheme('.cio-page{color:red').css).toBe('.cio-page{color:red}');
  });
});

describe('a private subresource that really connected', () => {
  it('fails the render on a browser reached over CDP, which has no egress proxy', async () => {
    const reserved = createTcpServer();
    await new Promise<void>((resolve) => reserved.listen(0, '127.0.0.1', resolve));
    const debuggingPort = (reserved.address() as AddressInfo).port;
    await new Promise<void>((resolve) => reserved.close(() => resolve()));
    const hosted = await chromium.launch({ headless: true, args: [`--remote-debugging-port=${debuggingPort}`] });
    const overCdp = createRenderer({
      userAgent: 'CourseBuilderTest/1.0',
      cdpEndpoint: `http://127.0.0.1:${debuggingPort}`,
      policy: REBINDS_EXCEPT_LOCALHOST
    });
    received.length = 0;

    try {
      await expect(overCdp.render(`${origin}/probe-private-script`, { timeoutMs: 20_000 })).rejects.toMatchObject({
        name: 'RenderBlockedError',
        address: '127.0.0.1'
      });
      expect(received).toContain('/app.js');
    } finally {
      await overCdp.close();
      await hosted.close();
    }
  }, 30_000);

  it('is refused by the egress proxy before it connects, so the render keeps the page', async () => {
    const proxied = createRenderer({ userAgent: 'CourseBuilderTest/1.0', policy: REBINDS_EXCEPT_LOCALHOST });
    received.length = 0;

    try {
      const rendered = await proxied.render(`${origin}/probe-private-script`, { timeoutMs: 20_000 });

      expect(rendered.html).toContain('<h1>Probe</h1>');
      expect(received).toEqual(['/probe-private-script']);
    } finally {
      await proxied.close();
    }
  }, 30_000);
});

describe('readSource with the headless renderer', () => {
  it('reads a page that is empty until its scripts run', async () => {
    const renderer = createRenderer({ userAgent: 'CourseBuilderTest/1.0', policy: LOCALHOST_ONLY });
    const url = `${origin}/docs/meters`;

    try {
      const result = await readSource({
        fetcher: localFetcher(),
        renderer,
        source: {
          kind: 'docs',
          url,
          title: 'Acme Docs',
          foundVia: 'site-link',
          foundAt: url,
          redirectChain: [url],
          ownership: 'own',
          evidence: 'linked-from-site',
          access: 'open',
          llmsTxtUrl: null,
          sitemapUrls: []
        },
        brandDomain: 'localhost',
        preferredLocale: 'en',
        maxPages: 10
      });

      expect(result.outcome).toBe('read');
      expect(result.tree.pages[0]).toMatchObject({ title: 'Connect a meter' });
      expect(result.tree.pages[0].content?.text).toContain('Connect a meter in Acme.');
    } finally {
      await renderer.close();
    }
  }, 60_000);
});

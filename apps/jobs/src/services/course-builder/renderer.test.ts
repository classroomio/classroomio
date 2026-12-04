import { createSocket, type Socket as UdpSocket } from 'node:dgram';
import { createServer, request as httpRequest, type Server } from 'node:http';
import { gzipSync } from 'node:zlib';
import { connect, createServer as createTcpServer, type AddressInfo, type Server as TcpServer } from 'node:net';

import { ALLOW_ALL_ROBOTS, readSource, type DiscoveryFetcher, type FetchResponse } from '@cio/course-builder';
import { chromium, type Browser } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { EGRESS_REFUSED_HEADER, startEgressProxy, type EgressProxy } from './egress-proxy';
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

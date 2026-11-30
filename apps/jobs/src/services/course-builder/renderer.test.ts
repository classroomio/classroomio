import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { ALLOW_ALL_ROBOTS, readSource, type DiscoveryFetcher, type FetchResponse } from '@cio/course-builder';
import { chromium, type Browser } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  browserUserAgent,
  createRenderer,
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
  if (path === '/secret') return { type: 'application/json', body: '{"secret":true}' };
  if (path === '/logo.png') return { type: 'image/png', body: '' };

  return null;
}

const LOCALHOST_ONLY: RendererPolicy = {
  allowHost: async (hostname) => hostname === 'localhost',
  allowAddress: (_address, hostname) => hostname === 'localhost'
};

const RESOLVES_PUBLIC_BUT_CONNECTS_PRIVATE: RendererPolicy = {
  allowHost: async () => true,
  allowAddress: () => false
};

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
    const page = pageFor(path, port);
    response.writeHead(page ? 200 : 404, { 'content-type': page?.type ?? 'text/plain' });
    response.end(page?.body ?? 'Not found');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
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

  it('refuses requests to private addresses before they are sent, and images', async () => {
    received.length = 0;

    const rendered = await renderer.render(`${origin}/probe-private`, { timeoutMs: 20_000 });

    expect(rendered.html).toContain('<h1>Probe</h1>');
    expect(received).toContain('/probe-private');
    expect(received).not.toContain('/secret');
    expect(received).not.toContain('/logo.png');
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

    try {
      await expect(rebound.render(`${origin}/docs/meters`, { timeoutMs: 20_000 })).rejects.toBeInstanceOf(
        RenderBlockedError
      );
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

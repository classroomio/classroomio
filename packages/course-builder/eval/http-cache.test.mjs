import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { withDiskCache } from './http-cache.mjs';

const directories = [];

function cacheDir() {
  const dir = mkdtempSync(join(tmpdir(), 'http-cache-test-'));
  directories.push(dir);

  return dir;
}

function fakeFetcher({ disallowed = new Set(), redirects = {} } = {}) {
  const calls = [];

  return {
    calls,
    robots: async (origin) => ({
      isAllowed: (url) => !disallowed.has(url),
      crawlDelayMs: 500,
      sitemaps: [`${origin}/sitemap.xml`],
      contentSignals: { 'ai-input': 'yes' },
      allowPaths: ['/guide/setup']
    }),
    async get(url) {
      calls.push(url);

      return { url: redirects[url] ?? url, status: 200, headers: {}, body: `page ${url}`, truncated: false };
    }
  };
}

afterEach(() => {
  for (const dir of directories.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('withDiskCache', () => {
  it('serves a cached page while robots.txt allows it', async () => {
    const dir = cacheDir();
    const inner = fakeFetcher();
    const cache = withDiskCache(inner, { dir });

    await cache.get('https://docs.example.com/a');
    await cache.get('https://docs.example.com/a');

    expect(inner.calls).toEqual(['https://docs.example.com/a']);
    expect(cache.stats).toEqual({ hits: 1, misses: 1 });
  });

  it('refetches a cached redirect whose destination robots.txt now disallows', async () => {
    const dir = cacheDir();
    const redirects = { 'https://docs.example.com/old': 'https://help.example.org/new' };
    await withDiskCache(fakeFetcher({ redirects }), { dir }).get('https://docs.example.com/old');

    const inner = fakeFetcher({ redirects, disallowed: new Set(['https://help.example.org/new']) });
    await withDiskCache(inner, { dir }).get('https://docs.example.com/old');

    expect(inner.calls).toEqual(['https://docs.example.com/old']);
  });

  it('replays the robots.txt discovery inputs of a live run offline, allowing every URL', async () => {
    const dir = cacheDir();
    await withDiskCache(fakeFetcher(), { dir }).robots('https://docs.example.com');

    const replayed = await withDiskCache(fakeFetcher(), { dir, offline: true }).robots('https://docs.example.com');

    expect(replayed.sitemaps).toEqual(['https://docs.example.com/sitemap.xml']);
    expect(replayed.allowPaths).toEqual(['/guide/setup']);
    expect(replayed.contentSignals).toEqual({ 'ai-input': 'yes' });
    expect(replayed.crawlDelayMs).toBe(0);
    expect(replayed.isAllowed('https://docs.example.com/anything')).toBe(true);
  });

  it('allows everything offline for an origin with no stored robots.txt', async () => {
    const replayed = await withDiskCache(fakeFetcher(), { dir: cacheDir(), offline: true }).robots(
      'https://unknown.example.com'
    );

    expect(replayed.sitemaps).toEqual([]);
    expect(replayed.isAllowed('https://unknown.example.com/x')).toBe(true);
  });
});

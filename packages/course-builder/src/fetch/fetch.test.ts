import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createGuardedLookup, createNodeFetcher } from './node-fetcher';
import { createFetcher, HOST_MEMORY_MS, PoliteFetcher } from './polite-fetcher';
import { isPrivateAddress } from './private-address';
import { parseAllowPaths, parseContentSignals, parseRobots } from './robots';
import { FetchError, type FetchResponse, type Fetcher } from './types';
import { untilAborted } from './abort';

const loopback = vi.hoisted(() => ({ allowed: false }));

vi.mock('./private-address', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./private-address')>();

  return {
    ...actual,
    isPrivateAddress: (address: string) =>
      !(loopback.allowed && ['127.0.0.1', '::1'].includes(address)) && actual.isPrivateAddress(address)
  };
});

function response(url: string, status: number, body = '', headers: Record<string, string> = {}): FetchResponse {
  return { url, status, body, headers, redirects: [], truncated: false };
}

describe('isPrivateAddress', () => {
  it('reads a bracketed IPv6 address as a browser reports it, and keeps private ones private', () => {
    expect(isPrivateAddress('[2600:9000:247d:5c00:b:f258:ee80:21]')).toBe(false);
    expect(isPrivateAddress('[::1]')).toBe(true);
    expect(isPrivateAddress('[fe80::1]')).toBe(true);
    expect(isPrivateAddress('not-an-address')).toBe(true);
  });
});

describe('robots', () => {
  const robotsText = [
    'User-agent: GPTBot',
    'Disallow: /',
    'Content-Signal: ai-input=no',
    '',
    'User-agent: *',
    'Crawl-delay: 2',
    'Disallow: /private/',
    'Content-Signal: search=yes, ai-train=no',
    '',
    'Sitemap: https://example.com/sitemap-index.xml'
  ].join('\n');

  it('applies only the groups that match our product token', () => {
    const rules = parseRobots('https://example.com/robots.txt', robotsText, 'ClassroomIO-CourseBuilder');

    expect(rules.isAllowed('https://example.com/docs/start')).toBe(true);
    expect(rules.isAllowed('https://example.com/private/x')).toBe(false);
    expect(rules.crawlDelayMs).toBe(2000);
    expect(rules.sitemaps).toEqual(['https://example.com/sitemap-index.xml']);
    expect(rules.contentSignals).toEqual({ search: 'yes', 'ai-train': 'no' });
  });

  it('lets a group that names us replace the * group, as RFC 9309 says', () => {
    const text = [
      'User-agent: *',
      'Allow: /admin/',
      'Content-Signal: ai-input=no',
      '',
      'User-agent: ClassroomIO-CourseBuilder',
      'Allow: /wiki/',
      'Disallow: /drafts/'
    ].join('\n');

    expect(parseAllowPaths(text, 'ClassroomIO-CourseBuilder')).toEqual(['/wiki/']);
    expect(parseContentSignals(text, 'ClassroomIO-CourseBuilder')).toEqual({});
    expect(parseAllowPaths(text, 'OtherBot')).toEqual(['/admin/']);
  });

  it('keeps the * group for a group that names only a prefix of our product token', () => {
    const text = ['User-agent: *', 'Content-Signal: ai-input=no', '', 'User-agent: ClassroomIO', 'Allow: /wiki/'].join(
      '\n'
    );

    expect(parseContentSignals(text, 'ClassroomIO-CourseBuilder')).toEqual({ 'ai-input': 'no' });
    expect(parseContentSignals(text, 'classroomio')).toEqual({});
  });

  it('keeps a group together across a Sitemap line between its user-agent lines', () => {
    const text = [
      'User-agent: TestBot',
      'Sitemap: https://example.com/sitemap.xml',
      'User-agent: OtherBot',
      'Content-Signal: ai-input=no'
    ].join('\n');

    expect(parseContentSignals(text, 'TestBot')).toEqual({ 'ai-input': 'no' });
  });

  it('reads a content signal that applies to every agent', () => {
    expect(parseContentSignals('User-agent: *\nContent-Signal: ai-input=no\nAllow: /', 'Anything')).toEqual({
      'ai-input': 'no'
    });
  });
});

describe('PoliteFetcher', () => {
  function fakeClock() {
    let now = 0;
    const waits: number[] = [];

    return {
      waits,
      now: () => now,
      sleep: async (ms: number) => {
        waits.push(ms);
        now += ms;
      },
      advance: (ms: number) => {
        now += ms;
      }
    };
  }

  it('refuses URLs that robots.txt disallows', async () => {
    const inner: Fetcher = {
      get: async (url) =>
        url.endsWith('/robots.txt') ? response(url, 200, 'User-agent: *\nDisallow: /admin') : response(url, 200, 'ok')
    };
    const clock = fakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', ...clock });

    await expect(fetcher.get('https://example.com/admin/users')).rejects.toBeInstanceOf(FetchError);
    await expect(fetcher.get('https://example.com/help')).resolves.toMatchObject({ status: 200 });
  });

  it('spaces requests to one host by the crawl delay and retries a 429 after Retry-After', async () => {
    let calls = 0;
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return response(url, 200, 'User-agent: *\nCrawl-delay: 1');

        calls += 1;

        return calls === 1 ? response(url, 429, '', { 'retry-after': '2' }) : response(url, 200, 'ok');
      }
    };
    const clock = fakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 100, ...clock });

    const first = await fetcher.get('https://example.com/a');
    await fetcher.get('https://example.com/b');

    expect(first.status).toBe(200);
    expect(clock.waits).toEqual([1000, 2000, 1000]);
  });

  it('pauses a host that asks for a long wait, so its next pages fail at once instead of a minute each', async () => {
    let calls = 0;
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return response(url, 404);
        calls += 1;

        return response(url, 429, '', { 'retry-after': '45' });
      }
    };
    const clock = fakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    const first = await fetcher.get('https://example.com/a');

    expect(first.status).toBe(429);
    expect(clock.waits).toEqual([]);
    await expect(fetcher.get('https://example.com/b')).rejects.toMatchObject({ reason: 'rate-limited' });
    expect(calls).toBe(1);

    clock.advance(45_000);
    await expect(fetcher.get('https://example.com/c')).resolves.toMatchObject({ status: 429 });
  });

  it('pauses a host after two throttled answers in a row, even when each asked for a short wait', async () => {
    let calls = 0;
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return response(url, 404);
        calls += 1;

        return response(url, 503, '', { 'retry-after': '1' });
      }
    };
    const clock = fakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    await fetcher.get('https://example.com/a');

    expect(calls).toBe(2);
    await expect(fetcher.get('https://example.com/b')).rejects.toMatchObject({ reason: 'rate-limited' });
    expect(calls).toBe(2);
  });

  it('reads a host that answered 429 more slowly for the rest of the run', async () => {
    let calls = 0;
    const clock = fakeClock();
    const starts: Array<[string, number]> = [];
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return response(url, 404);
        calls += 1;
        starts.push([new URL(url).pathname, clock.now()]);

        return calls === 1 ? response(url, 429, '', { 'retry-after': '0' }) : response(url, 200, 'ok');
      }
    };
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 100, ...clock });

    await fetcher.get('https://example.com/a');
    await fetcher.get('https://example.com/b');
    await fetcher.get('https://other.example/c');
    await fetcher.get('https://other.example/d');

    const [throttled, retry, next, other, otherNext] = starts.map(([, at]) => at);
    expect(starts.map(([path]) => path)).toEqual(['/a', '/a', '/b', '/c', '/d']);
    expect(retry - throttled).toBeGreaterThanOrEqual(100);
    expect(next - retry).toBeGreaterThanOrEqual(1000);
    expect(otherNext - other).toBe(100);
  });

  it('counts the crawl delay from each request start, so a slow page is not followed by the full delay again', async () => {
    const clock = fakeClock();
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return response(url, 200, 'User-agent: *\nCrawl-delay: 1');

        await clock.sleep(url.endsWith('/slow') ? 1500 : 400);

        return response(url, 200, 'ok');
      }
    };
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 100, ...clock });

    await fetcher.get('https://example.com/slow');
    await fetcher.get('https://example.com/fast');
    await fetcher.get('https://example.com/next');

    expect(clock.waits).toEqual([1000, 1500, 400, 600, 400]);
  });

  it.each(['EPROTO', 'ERR_TLS_CERT_ALTNAME_INVALID'])(
    'fails at once on %s, without retries or robots.txt patience',
    async (code) => {
      let calls = 0;
      const inner: Fetcher = {
        get: async (url) => {
          calls += 1;
          throw new FetchError('unreachable', url, code);
        }
      };
      const clock = fakeClock();
      const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

      await expect(fetcher.get('https://academy.example.com/')).rejects.toMatchObject({
        reason: 'unreachable',
        detail: code
      });
      expect(calls).toBe(1);
      expect(clock.waits).toEqual([]);
    }
  );

  it('marks a host blocked for a while when its first page answer is a slow 429 without Retry-After', async () => {
    let pageCalls = 0;
    const clock = fakeClock();
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return response(url, 404);

        pageCalls += 1;
        clock.advance(12_000);

        return response(url, 429);
      }
    };
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    await expect(fetcher.get('https://devrev.example/docs')).resolves.toMatchObject({ slowRefusal: true });
    await expect(fetcher.get('https://devrev.example/docs/two')).rejects.toMatchObject({ reason: 'blocked' });
    expect(pageCalls).toBe(1);

    clock.advance(HOST_MEMORY_MS);
    await fetcher.get('https://devrev.example/docs/three');
    expect(pageCalls).toBe(2);
  });

  it('never blocks a host for a slow robots.txt or a slow 503, which only ask for patience', async () => {
    const clock = fakeClock();
    let robotsCalls = 0;
    let pageCalls = 0;
    const inner: Fetcher = {
      get: async (url) => {
        clock.advance(12_000);
        if (url.endsWith('/robots.txt')) {
          robotsCalls += 1;

          return robotsCalls === 1 ? response(url, 503) : response(url, 404);
        }

        pageCalls += 1;

        return pageCalls === 1 ? response(url, 503) : response(url, 200, 'ok');
      }
    };
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    await expect(fetcher.get('https://cold-dyno.example/')).resolves.toMatchObject({ status: 200 });
    expect(pageCalls).toBe(2);
  });

  it('asks again for a robots.txt whose read failed, instead of keeping the failure', async () => {
    let robotsCalls = 0;
    const inner: Fetcher = {
      get: async (url) => {
        if (!url.endsWith('/robots.txt')) return response(url, 200, 'ok');

        robotsCalls += 1;
        if (robotsCalls === 1) throw new FetchError('timeout', url);

        return response(url, 404);
      }
    };
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, maxRetries: 0, ...fakeClock() });

    await expect(fetcher.get('https://slow.example/a')).rejects.toMatchObject({ reason: 'timeout' });
    await expect(fetcher.get('https://slow.example/a')).resolves.toMatchObject({ status: 200 });
    expect(robotsCalls).toBe(2);
  });

  it('reports the pause a throttled answer put on its host, and the same pause to the pages that meet it', async () => {
    const clock = fakeClock();
    const inner: Fetcher = {
      get: async (url) => (url.endsWith('/robots.txt') ? response(url, 404) : response(url, 429))
    };
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    const answer = await fetcher.get('https://busy.example/a');
    const refused = await fetcher.get('https://busy.example/b').catch((error: FetchError) => error);

    expect(answer.hostPause).toEqual({ untilMs: clock.now() + 10_000, remainingMs: 10_000 });
    expect(refused).toMatchObject({ reason: 'rate-limited', pause: { untilMs: answer.hostPause!.untilMs } });
  });

  it('stops waiting and asks nothing more once the request signal aborts', async () => {
    let pageCalls = 0;
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return response(url, 404);

        pageCalls += 1;
        throw new FetchError('unreachable', url, 'ECONNRESET');
      }
    };
    const controller = new AbortController();
    const fetcher = new PoliteFetcher(inner, {
      productToken: 'Test',
      minGapMs: 0,
      now: () => 0,
      sleep: () => new Promise(() => controller.abort(new Error('read is over')))
    });

    await expect(fetcher.get('https://flaky.example/a', { signal: controller.signal })).rejects.toThrow('read is over');
    expect(pageCalls).toBe(1);
  });

  it('retries a failed host lookup once after 2 s before it counts as permanent', async () => {
    let calls = 0;
    const inner: Fetcher = {
      get: async (url) => {
        calls += 1;
        throw new FetchError('unreachable', url, 'ENOTFOUND');
      }
    };
    const clock = fakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    await expect(fetcher.get('https://academy.example.com/')).rejects.toMatchObject({ detail: 'ENOTFOUND' });
    expect(calls).toBe(2);
    expect(clock.waits).toEqual([2000]);
  });

  it('gives a host that never answers no robots.txt patience after its retries time out', async () => {
    let calls = 0;
    const inner: Fetcher = {
      get: async (url) => {
        calls += 1;
        throw new FetchError('timeout', url);
      }
    };
    const clock = fakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    await expect(fetcher.get('https://help.example.com/')).rejects.toMatchObject({ reason: 'timeout' });
    expect(calls).toBe(4);
    expect(clock.waits).toEqual([2000, 4000, 8000]);
  });

  it('keeps retrying a refused connection, which passes under load', async () => {
    let calls = 0;
    const inner: Fetcher = {
      get: async (url) => {
        calls += 1;
        if (calls === 1) throw new FetchError('unreachable', url, 'ECONNRESET');

        return response(url, 404);
      }
    };
    const clock = fakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    await fetcher.robots('https://example.com');

    expect(calls).toBe(2);
    expect(clock.waits).toEqual([2000]);
  });

  it('treats a robots.txt server error as a full disallow', async () => {
    const inner: Fetcher = { get: async (url) => response(url, url.endsWith('/robots.txt') ? 503 : 200) };
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', ...fakeClock() });

    await expect(fetcher.get('https://example.com/')).rejects.toMatchObject({ reason: 'robots-disallowed' });
  });

  it('retries a network failure with backoff and returns the page once it answers', async () => {
    let attempts = 0;
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return response(url, 404);

        attempts += 1;
        if (attempts < 3) throw new FetchError('unreachable', url, 'ECONNRESET');

        return response(url, 200, 'ok');
      }
    };
    const clock = fakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    await expect(fetcher.get('https://example.com/a')).resolves.toMatchObject({ status: 200 });
    expect(clock.waits).toEqual([2000, 4000]);
  });

  it('gives up on a page that stays unreachable, and never retries a refusal', async () => {
    const unreachable: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return response(url, 404);

        throw new FetchError('timeout', url);
      }
    };
    const blocked: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return response(url, 404);

        throw new FetchError('blocked-address', url);
      }
    };
    const clock = fakeClock();

    await expect(
      new PoliteFetcher(unreachable, { productToken: 'Test', minGapMs: 0, ...clock }).get('https://example.com/a')
    ).rejects.toMatchObject({ reason: 'timeout' });
    expect(clock.waits).toEqual([2000, 4000, 8000]);
    await expect(
      new PoliteFetcher(blocked, { productToken: 'Test', ...fakeClock() }).get('https://example.com/a')
    ).rejects.toMatchObject({ reason: 'blocked-address' });
  });

  it('tries a refused address only once', async () => {
    let pageAttempts = 0;
    const blocked: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return response(url, 404);

        pageAttempts += 1;

        throw new FetchError('blocked-address', url);
      }
    };

    await expect(
      new PoliteFetcher(blocked, { productToken: 'Test', ...fakeClock() }).get('https://example.com/a')
    ).rejects.toMatchObject({ reason: 'blocked-address' });
    expect(pageAttempts).toBe(1);
  });

  it('treats a robots.txt that cannot be reached as a full disallow', async () => {
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) throw new FetchError('unreachable', url);

        return response(url, 200);
      }
    };
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', ...fakeClock() });

    await expect(fetcher.get('https://example.com/')).rejects.toMatchObject({ reason: 'robots-disallowed' });
  });

  it('keeps asking for a robots.txt that fails for a while, instead of losing the site', async () => {
    let robotsAttempts = 0;
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) {
          robotsAttempts += 1;
          if (robotsAttempts <= 6) throw new FetchError('unreachable', url);
        }

        return response(url, 200);
      }
    };
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', ...fakeClock() });

    await expect(fetcher.get('https://example.com/')).resolves.toMatchObject({ status: 200 });
    expect(robotsAttempts).toBe(7);
  });
});

describe('guarded DNS lookup', () => {
  function lookup(lookupImpl: ReturnType<typeof createGuardedLookup>, hostname: string) {
    return new Promise<{ error: NodeJS.ErrnoException | null; address: unknown }>((resolve) =>
      lookupImpl(hostname, {}, (error, address) => resolve({ error, address }))
    );
  }

  it('retries a transient resolver failure and then answers from its cache', async () => {
    const calls: string[] = [];
    let failures = 1;
    const guarded = createGuardedLookup({
      retryDelaysMs: [0, 0],
      resolve: (hostname, _options, callback) => {
        calls.push(hostname);
        if (failures-- > 0) return callback(Object.assign(new Error('again'), { code: 'EAI_AGAIN' }), []);

        callback(null, [{ address: '93.184.216.34', family: 4 }]);
      }
    });

    expect(await lookup(guarded, 'docs.acme.com')).toEqual({ error: null, address: '93.184.216.34' });
    expect(await lookup(guarded, 'docs.acme.com')).toEqual({ error: null, address: '93.184.216.34' });
    expect(calls).toEqual(['docs.acme.com', 'docs.acme.com']);
  });

  it('refuses a private address even when it comes from the cache, and stops retrying a host that does not exist', async () => {
    let resolutions = 0;
    const guarded = createGuardedLookup({
      retryDelaysMs: [0, 0],
      resolve: (hostname, _options, callback) => {
        resolutions += 1;
        if (hostname === 'missing.acme.com') return callback(Object.assign(new Error('nx'), { code: 'ENOTFOUND' }), []);

        callback(null, [{ address: '10.0.0.5', family: 4 }]);
      }
    });

    expect((await lookup(guarded, 'internal.acme.com')).error?.code).toBe('EBLOCKED');
    expect((await lookup(guarded, 'internal.acme.com')).error?.code).toBe('EBLOCKED');
    expect((await lookup(guarded, 'missing.acme.com')).error?.code).toBe('ENOTFOUND');
    expect(resolutions).toBe(4);
  });
});

describe('untilAborted', () => {
  it('handles the rejection of work started after the signal aborted', async () => {
    const controller = new AbortController();
    controller.abort(new Error('stopped'));
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);

    try {
      await expect(untilAborted(Promise.reject(new Error('late')), controller.signal)).rejects.toThrow('stopped');
      await new Promise((resolve) => setTimeout(resolve, 0));
    } finally {
      process.off('unhandledRejection', unhandled);
    }

    expect(unhandled).not.toHaveBeenCalled();
  });
});

function politeResponse(
  url: string,
  status: number,
  body = '',
  headers: Record<string, string> = {},
  redirects: string[] = []
): FetchResponse {
  return { url, status, body, headers, redirects, truncated: false };
}

function politeFakeClock() {
  let now = 0;
  const waits: number[] = [];

  return {
    waits,
    now: () => now,
    sleep: async (ms: number) => {
      waits.push(ms);
      now += ms;
    },
    advance: (ms: number) => {
      now += ms;
    }
  };
}

describe('PoliteFetcher host policy', () => {
  it('does not take a throttled robots.txt as allowing everything, and asks again once a long pause ends', async () => {
    let robotsThrottled = true;
    const inner: Fetcher = {
      get: async (url) => {
        if (!url.endsWith('/robots.txt')) return politeResponse(url, 200, 'ok');
        if (robotsThrottled) return politeResponse(url, 429, '', { 'retry-after': '120' });

        return politeResponse(url, 200, 'User-agent: *\nDisallow: /admin');
      }
    };
    const clock = politeFakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    await expect(fetcher.get('https://example.com/admin')).rejects.toMatchObject({ reason: 'rate-limited' });

    expect(clock.waits).toEqual([]);

    robotsThrottled = false;
    clock.advance(120_000);
    await expect(fetcher.get('https://example.com/admin')).rejects.toMatchObject({ reason: 'robots-disallowed' });
  });

  it('waits out a short pause on robots.txt before asking for it again, and reads it once it recovers', async () => {
    let robotsCalls = 0;
    const inner: Fetcher = {
      get: async (url) => {
        if (!url.endsWith('/robots.txt')) return politeResponse(url, 200, 'ok');
        robotsCalls += 1;
        if (robotsCalls === 1) return politeResponse(url, 429, '', { 'retry-after': '30' });

        return politeResponse(url, 200, 'User-agent: *\nDisallow: /admin');
      }
    };
    const clock = politeFakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    await expect(fetcher.get('https://example.com/admin')).rejects.toMatchObject({ reason: 'robots-disallowed' });
    expect(robotsCalls).toBe(2);
    expect(clock.waits).toEqual([30_000]);
  });

  it('waits out a short pause a queued robots read reports instead of failing at once', async () => {
    const inner: Fetcher = {
      get: async (url) => {
        if (url === 'https://b.example.com/robots.txt') {
          return politeResponse(url, 301, '', { location: 'https://shared.example/robots.txt' });
        }
        if (url === 'https://shared.example/robots.txt') {
          return politeResponse(url, 200, 'User-agent: *\nAllow: /');
        }

        return politeResponse(url, 200, 'ok');
      }
    };
    const clock = politeFakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });
    const throttling = Reflect.get(fetcher, 'throttling') as Map<
      string,
      { strikes: number; struckAt: number; pausedUntil: number }
    >;
    throttling.set('shared.example', { strikes: 1, struckAt: 0, pausedUntil: 30_000 });

    const rules = await fetcher.robots('https://b.example.com');

    expect(rules.isAllowed('https://b.example.com/')).toBe(true);
    expect(clock.waits).toEqual([30_000]);
  });

  it('ends a shared robots read when its last waiter leaves, keeping it for the waiters that stay', async () => {
    let holdRobots = true;
    let releaseHeld!: () => void;
    const robotsCalls: string[] = [];
    const inner: Fetcher = {
      get: async (url) => {
        robotsCalls.push(url);
        if (!url.endsWith('/robots.txt')) return politeResponse(url, 200, 'ok');
        if (holdRobots) {
          return new Promise<FetchResponse>((resolve) => {
            releaseHeld = () => resolve(politeResponse(url, 200, 'User-agent: *\nAllow: /'));
          });
        }

        return politeResponse(url, 200, 'User-agent: *\nAllow: /');
      }
    };
    const clock = politeFakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    const leaving = new AbortController();
    const first = fetcher.robots('https://example.com', leaving.signal);
    const second = fetcher.robots('https://example.com');
    leaving.abort();
    await expect(first).rejects.toBe(leaving.signal.reason);

    releaseHeld();
    holdRobots = false;
    expect((await second).isAllowed('https://example.com/')).toBe(true);
    expect(robotsCalls.filter((url) => url === 'https://example.com/robots.txt')).toHaveLength(1);

    const alone = new AbortController();
    const only = untilAborted(fetcher.robots('https://other.example', alone.signal), alone.signal);
    alone.abort();
    await expect(only).rejects.toBe(alone.signal.reason);
    expect(robotsReads('https://other.example')).toBe(0);

    const retry = await fetcher.robots('https://other.example');
    expect(retry.isAllowed('https://other.example/')).toBe(true);
    function robotsReads(origin: string) {
      return robotsCalls.filter((url) => url === `${origin}/robots.txt`).length;
    }
    expect(robotsReads('https://other.example')).toBe(1);
  });

  it('does not start a robots read for a caller that already left', async () => {
    const robotsCalls: string[] = [];
    const inner: Fetcher = {
      get: async (url) => {
        robotsCalls.push(url);

        return politeResponse(url, 200, '');
      }
    };
    const clock = politeFakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });
    const controller = new AbortController();
    controller.abort();

    await expect(fetcher.robots('https://example.com', controller.signal)).rejects.toBe(controller.signal.reason);
    expect(robotsCalls).toEqual([]);
  });

  it('starts no patience timer for a robots read the last waiter left', async () => {
    const controller = new AbortController();
    const inner: Fetcher = {
      get: async (url) => {
        controller.abort(new Error('left'));

        throw new FetchError('unreachable', url, 'ECONNRESET');
      }
    };
    const clock = politeFakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    await expect(fetcher.robots('https://example.com', controller.signal)).rejects.toThrow('left');
    expect(clock.waits).toEqual([]);
  });

  it("reads a robots.txt redirect in the destination host's queue, keeping that host's pause", async () => {
    const requested: string[] = [];
    const inner: Fetcher = {
      get: async (url) => {
        requested.push(url);
        if (url === 'https://a.example.com/robots.txt') {
          return politeResponse(url, 301, '', { location: 'https://b.example.com/robots.txt' });
        }
        if (url === 'https://b.example.com/robots.txt') return politeResponse(url, 200, 'User-agent: *\nDisallow: /x');

        return politeResponse(url, 429, '', { 'retry-after': '600' });
      }
    };
    const clock = politeFakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    await fetcher.get('https://b.example.com/page');
    await expect(fetcher.robots('https://a.example.com')).rejects.toMatchObject({ reason: 'rate-limited' });
    const destinationReads = () => requested.filter((url) => url === 'https://b.example.com/robots.txt').length;
    expect(destinationReads()).toBe(1);

    clock.advance(600_000);
    const rules = await fetcher.robots('https://a.example.com');

    expect(destinationReads()).toBe(2);
    expect(rules.isAllowed('https://a.example.com/x')).toBe(false);
    expect(rules.isAllowed('https://a.example.com/y')).toBe(true);
  });

  it('keeps a host closed for as long as a long Retry-After asks', async () => {
    const inner: Fetcher = {
      get: async (url) =>
        url.endsWith('/robots.txt') ? politeResponse(url, 404) : politeResponse(url, 503, '', { 'retry-after': '120' })
    };
    const clock = politeFakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    const answer = await fetcher.get('https://example.com/a');
    clock.advance(90_000);

    expect(answer.hostPause).toEqual({ untilMs: 120_000, remainingMs: 120_000 });
    await expect(fetcher.get('https://example.com/b')).rejects.toMatchObject({ reason: 'rate-limited' });
  });

  it('forgets a throttled answer that never became a pause once host memory expires', async () => {
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return politeResponse(url, 404);

        return url.startsWith('https://example.com')
          ? politeResponse(url, 503, '', { 'retry-after': '1' })
          : politeResponse(url, 200, 'ok');
      }
    };
    const clock = politeFakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, maxRetries: 0, ...clock });
    const throttling = Reflect.get(fetcher, 'throttling') as Map<string, unknown>;

    await fetcher.get('https://example.com/a');
    expect(throttling.has('example.com')).toBe(true);

    clock.advance(HOST_MEMORY_MS + 60_000);
    await fetcher.get('https://other.example/b');

    expect(throttling.has('example.com')).toBe(false);
  });

  it('refuses a queued request when the request ahead of it paused the host', async () => {
    let pageCalls = 0;
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return politeResponse(url, 404);
        pageCalls += 1;

        return politeResponse(url, 429, '', { 'retry-after': '45' });
      }
    };
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...politeFakeClock() });

    const [first, second] = await Promise.allSettled([
      fetcher.get('https://example.com/a'),
      fetcher.get('https://example.com/b')
    ]);

    expect(first).toMatchObject({ status: 'fulfilled', value: { status: 429 } });
    expect(second).toMatchObject({ status: 'rejected', reason: { reason: 'rate-limited' } });
    expect(pageCalls).toBe(1);
  });

  it('refuses a queued request when the request ahead of it got the host blocked', async () => {
    let pageCalls = 0;
    const clock = politeFakeClock();
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return politeResponse(url, 404);
        pageCalls += 1;
        clock.advance(12_000);

        return politeResponse(url, 429);
      }
    };
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    const [first, second] = await Promise.allSettled([
      fetcher.get('https://example.com/a'),
      fetcher.get('https://example.com/b')
    ]);

    expect(first).toMatchObject({ status: 'fulfilled', value: { slowRefusal: true } });
    expect(second).toMatchObject({ status: 'rejected', reason: { reason: 'blocked' } });
    expect(pageCalls).toBe(1);
  });

  it('keeps the host gap between a throttled answer and its retry', async () => {
    let pageCalls = 0;
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return politeResponse(url, 200, 'User-agent: *\nCrawl-delay: 3');
        pageCalls += 1;

        return pageCalls === 1 ? politeResponse(url, 429, '', { 'retry-after': '0' }) : politeResponse(url, 200, 'ok');
      }
    };
    const clock = politeFakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    await fetcher.get('https://example.com/a');

    expect(clock.waits).toEqual([3000, 0, 3000]);
  });

  it('reads a Retry-After given as an HTTP date', async () => {
    const inner: Fetcher = {
      get: async (url) =>
        url.endsWith('/robots.txt')
          ? politeResponse(url, 404)
          : politeResponse(url, 429, '', { 'retry-after': new Date(45_000).toUTCString() })
    };
    const clock = politeFakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...clock });

    const answer = await fetcher.get('https://example.com/a');

    expect(answer.hostPause).toEqual({ untilMs: 45_000, remainingMs: 45_000 });
    expect(clock.waits).toEqual([]);
  });

  it('counts throttled answers on separate pages toward a pause when retries are off', async () => {
    let pageCalls = 0;
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return politeResponse(url, 404);
        pageCalls += 1;

        return politeResponse(url, 503, '', { 'retry-after': '1' });
      }
    };
    const fetcher = new PoliteFetcher(inner, {
      productToken: 'Test',
      minGapMs: 0,
      maxRetries: 0,
      ...politeFakeClock()
    });

    await fetcher.get('https://example.com/a');
    const second = await fetcher.get('https://example.com/b');

    expect(second.hostPause).toBeDefined();
    await expect(fetcher.get('https://example.com/c')).rejects.toMatchObject({ reason: 'rate-limited' });
    expect(pageCalls).toBe(2);
  });

  it('follows a redirect one hop at a time and never requests a hop robots.txt disallows', async () => {
    const requested: string[] = [];
    const robotsFollowed: boolean[] = [];
    const inner: Fetcher = {
      get: async (url, options) => {
        if (url.endsWith('/robots.txt')) {
          robotsFollowed.push(options?.followRedirect?.('https://example.com/elsewhere') !== false);

          return politeResponse(url, 200, 'User-agent: *\nDisallow: /private');
        }
        requested.push(url);
        if (options?.followRedirect?.('https://example.com/next') !== false) throw new Error('inner must not follow');
        if (url.endsWith('/old-report')) return politeResponse(url, 301, '', { location: '/report' });
        if (url.endsWith('/report')) return politeResponse(url, 302, '', { location: '/private/report' });

        return politeResponse(url, 200, 'secret');
      }
    };
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...politeFakeClock() });

    await expect(fetcher.get('https://example.com/old-report')).rejects.toMatchObject({
      reason: 'robots-disallowed',
      url: 'https://example.com/private/report'
    });
    expect(requested).toEqual(['https://example.com/old-report', 'https://example.com/report']);
    expect(robotsFollowed).toEqual([false]);
  });

  it('returns the page a redirect reached, with every hop before it', async () => {
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return politeResponse(url, 404);
        if (url === 'https://example.com/a')
          return politeResponse(url, 301, '', { location: 'https://www.example.com/a' });
        if (url === 'https://www.example.com/a') return politeResponse(url, 302, '', { location: '/a/' });

        return politeResponse(url, 200, 'page');
      }
    };
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...politeFakeClock() });

    await expect(fetcher.get('https://example.com/a')).resolves.toMatchObject({
      url: 'https://www.example.com/a/',
      status: 200,
      body: 'page',
      redirects: ['https://example.com/a', 'https://www.example.com/a']
    });
  });

  it("holds a redirect hop to its own host's pause, and asks that host's robots.txt first", async () => {
    const requested: string[] = [];
    const inner: Fetcher = {
      get: async (url) => {
        requested.push(url);
        if (url.endsWith('/robots.txt')) return politeResponse(url, 404);
        if (url === 'https://docs.example/start')
          return politeResponse(url, 302, '', { location: 'https://cdn.example/start' });

        return politeResponse(url, 429, '', { 'retry-after': '45' });
      }
    };
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...politeFakeClock() });

    await fetcher.get('https://cdn.example/other');
    await expect(fetcher.get('https://docs.example/start')).rejects.toMatchObject({ reason: 'rate-limited' });
    expect(requested).toEqual([
      'https://cdn.example/robots.txt',
      'https://cdn.example/other',
      'https://docs.example/robots.txt',
      'https://docs.example/start'
    ]);
  });

  it("returns a redirect unfollowed when the caller's followRedirect refuses its target", async () => {
    const requested: string[] = [];
    const inner: Fetcher = {
      get: async (url) => {
        requested.push(url);
        if (url.endsWith('/robots.txt')) return politeResponse(url, 404);

        return politeResponse(url, 302, '', { location: 'https://login.example/sso' });
      }
    };
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...politeFakeClock() });

    const answer = await fetcher.get('https://docs.example/a', {
      followRedirect: (url) => new URL(url).host === 'docs.example'
    });

    expect(answer).toMatchObject({ url: 'https://docs.example/a', status: 302, redirects: [] });
    expect(requested).toEqual(['https://docs.example/robots.txt', 'https://docs.example/a']);
  });

  it('gives up after five redirects and refuses a redirect to anything but http or https', async () => {
    let hops = 0;
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return politeResponse(url, 404);
        if (url.endsWith('/script')) return politeResponse(url, 302, '', { location: 'javascript:alert(1)' });
        hops += 1;

        return politeResponse(url, 302, '', { location: `/loop/${hops}` });
      }
    };
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0, ...politeFakeClock() });

    await expect(fetcher.get('https://example.com/loop/0')).rejects.toMatchObject({ reason: 'too-many-redirects' });
    expect(hops).toBe(6);
    await expect(fetcher.get('https://example.com/script')).rejects.toMatchObject({ reason: 'invalid-url' });
  });

  it('asks nothing, not even robots.txt, for a request whose signal already aborted', async () => {
    let calls = 0;
    const inner: Fetcher = {
      get: async (url) => {
        calls += 1;

        return politeResponse(url, 200);
      }
    };
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', ...politeFakeClock() });

    await expect(fetcher.get('https://example.com/a', { signal: AbortSignal.abort() })).rejects.toThrow();
    expect(calls).toBe(0);
  });
});

describe('isPrivateAddress special-purpose ranges', () => {
  it('refuses documentation addresses', () => {
    for (const address of ['192.0.2.1', '198.51.100.7', '203.0.113.200', '2001:db8::1', '3fff::', '3fff:fff:ffff::1']) {
      expect(isPrivateAddress(address), address).toBe(true);
    }
  });

  it('allows ordinary public addresses next to them', () => {
    for (const address of [
      '192.0.3.1',
      '198.51.101.7',
      '203.0.114.1',
      '2001:4860:4860::8888',
      '8.8.8.8',
      '3fff:1000::1'
    ]) {
      expect(isPrivateAddress(address), address).toBe(false);
    }
  });
});

describe('node fetcher bodies', () => {
  const page = Buffer.from(Array.from({ length: 4_000 }, (_, index) => `<p>Paragraph ${index}</p>`).join(''));
  let handle: http.RequestListener = () => undefined;
  let origin = '';
  const server = http.createServer((request, reply) => handle(request, reply));

  beforeAll(async () => {
    loopback.allowed = true;
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `http://localhost:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    loopback.allowed = false;
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  it('rejects a gzip body the server closes half way, as a network failure, without waiting for the timeout', async () => {
    const zipped = gzipSync(page);
    handle = (_request, reply) => {
      reply.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' });
      reply.write(zipped.subarray(0, zipped.length / 2), () => reply.socket?.destroy());
    };

    const started = Date.now();
    await expect(createNodeFetcher('Test').get(`${origin}/half`, { timeoutMs: 30_000 })).rejects.toMatchObject({
      reason: 'unreachable'
    });
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it('closes a redirect that keeps sending a body instead of draining it', async () => {
    let closed: Promise<void> = Promise.resolve();
    handle = (_request, reply) => {
      closed = new Promise((resolve) => reply.on('close', () => resolve()));
      reply.writeHead(302, { location: '/next' });
      reply.write(page);
    };

    const answer = await createNodeFetcher('Test').get(`${origin}/moved`, { followRedirect: () => false });
    await closed;

    expect(answer.status).toBe(302);
  });

  it('closes the connection when a compressed body cannot be decoded', async () => {
    let closed: Promise<void> = Promise.resolve();
    handle = (_request, reply) => {
      closed = new Promise((resolve) => reply.on('close', () => resolve()));
      reply.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' });
      reply.write(Buffer.from('this is not gzip at all, and the body never ends'));
    };

    await expect(createNodeFetcher('Test').get(`${origin}/garbled`, { timeoutMs: 30_000 })).rejects.toMatchObject({
      reason: 'unreachable'
    });
    await closed;
  });

  it('rejects a plain body shorter than its content-length', async () => {
    handle = (_request, reply) => {
      reply.writeHead(200, { 'content-type': 'text/html', 'content-length': String(page.length) });
      reply.write(page.subarray(0, 100), () => reply.socket?.destroy());
    };

    await expect(createNodeFetcher('Test').get(`${origin}/short`, { timeoutMs: 30_000 })).rejects.toMatchObject({
      reason: 'unreachable'
    });
  });

  it('keeps the timeout armed while a body is still arriving', async () => {
    handle = (_request, reply) => {
      reply.writeHead(200, { 'content-type': 'text/html' });
      reply.write(page.subarray(0, 100));
    };

    await expect(createNodeFetcher('Test').get(`${origin}/stalled`, { timeoutMs: 300 })).rejects.toMatchObject({
      reason: 'timeout'
    });
  });

  it('retries a download that was dropped, and reads the whole page the second time', async () => {
    const zipped = gzipSync(page);
    let pageRequests = 0;
    handle = (request, reply) => {
      if (request.url === '/robots.txt') {
        reply.writeHead(404).end();
        return;
      }
      pageRequests += 1;
      reply.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' });
      if (pageRequests > 1) {
        reply.end(zipped);
        return;
      }
      reply.write(zipped.subarray(0, zipped.length / 2), () => reply.socket?.destroy());
    };
    const fetcher = createFetcher({ minGapMs: 0, sleep: async () => undefined });

    const answer = await fetcher.get(`${origin}/dropped`);

    expect(pageRequests).toBe(2);
    expect(answer.body).toBe(page.toString('utf8'));
  });
});

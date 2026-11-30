import { describe, expect, it } from 'vitest';

import { createGuardedLookup } from './node-fetcher';
import { HOST_MEMORY_MS, PoliteFetcher } from './polite-fetcher';
import { isPrivateAddress } from './private-address';
import { parseAllowPaths, parseContentSignals, parseRobots } from './robots';
import { FetchError, type FetchResponse, type Fetcher } from './types';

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
    const inner: Fetcher = {
      get: async (url) => {
        if (url.endsWith('/robots.txt')) return response(url, 404);
        calls += 1;

        return calls === 1 ? response(url, 429, '', { 'retry-after': '0' }) : response(url, 200, 'ok');
      }
    };
    const clock = fakeClock();
    const fetcher = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 100, ...clock });

    await fetcher.get('https://example.com/a');
    await fetcher.get('https://example.com/b');
    await fetcher.get('https://other.example/c');
    await fetcher.get('https://other.example/d');

    expect(clock.waits).toEqual([100, 0, 1000, 100, 100]);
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

        return { url, status: 404, headers: {}, body: '', truncated: false };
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

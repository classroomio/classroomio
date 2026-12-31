import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';

const fetchMock = vi.fn();

function tooManyRequests(retryAfterSeconds: number, scope = 'global') {
  return new Response('{}', {
    status: 429,
    headers: { 'Retry-After': String(retryAfterSeconds), 'X-RateLimit-Scope': scope }
  });
}

describe('rateLimitedFetch', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    fetchMock.mockReset();
    vi.stubGlobal('window', {});
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('holds every request after a 429 until Retry-After has passed', async () => {
    const { rateLimitedFetch, rateLimitedUntil } = await import('./rate-limit');
    fetchMock.mockResolvedValueOnce(tooManyRequests(30));

    const first = await rateLimitedFetch('https://app.test/proxy/course/abc');
    const held = await rateLimitedFetch('https://app.test/proxy/account');

    expect(first.status).toBe(429);
    expect(held.status).toBe(429);
    expect(await held.json()).toMatchObject({ error: 'Too Many Requests' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(get(rateLimitedUntil)).not.toBeNull();

    vi.advanceTimersByTime(30_000);
    fetchMock.mockResolvedValueOnce(new Response('{}'));

    const released = await rateLimitedFetch('https://app.test/proxy/account');

    expect(released.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(get(rateLimitedUntil)).toBeNull();
  });

  it('lets session checks and sign-out through while requests are held', async () => {
    const { rateLimitedFetch } = await import('./rate-limit');
    fetchMock.mockResolvedValueOnce(tooManyRequests(60));
    await rateLimitedFetch('https://app.test/proxy/account');

    fetchMock.mockResolvedValue(new Response('{}'));
    const session = await rateLimitedFetch('https://app.test/proxy/api/auth/get-session');
    const signOut = await rateLimitedFetch('https://app.test/proxy/api/auth/sign-out', { method: 'POST' });

    expect(session.status).toBe(200);
    expect(signOut.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not hold other requests after a 429 from a single route limiter', async () => {
    const { rateLimitedFetch, rateLimitedUntil } = await import('./rate-limit');
    fetchMock.mockResolvedValueOnce(tooManyRequests(3600, 'route'));
    await rateLimitedFetch('https://app.test/proxy/unsplash/search');

    fetchMock.mockResolvedValueOnce(new Response('{}'));
    const next = await rateLimitedFetch('https://app.test/proxy/course/abc');

    expect(next.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(get(rateLimitedUntil)).toBeNull();
  });
});

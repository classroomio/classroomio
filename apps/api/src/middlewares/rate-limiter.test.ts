import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';

const isAllowed = vi.hoisted(() => vi.fn());

vi.mock('@cio/core/config/env', () => ({ env: { NODE_ENV: 'production' } }));
vi.mock('@cio/core/utils/redis/redis', () => ({ redis: {}, logRedisUnavailableOnce: vi.fn() }));
vi.mock('../utils/redis/key-generators', () => ({
  userKeyGenerator: () => 'user-1',
  activityRuntimeKeyGenerator: () => 'try-1'
}));
vi.mock('@api/utils/redis/limiter', () => ({
  RedisRateLimiter: class {
    isAllowed = isAllowed;
  }
}));

import defaultRateLimiter, { createRateLimiter } from './rate-limiter';

function appWith(limiter: ReturnType<typeof createRateLimiter>) {
  return new Hono().use('*', limiter).get('/course', (c) => c.json({ success: true }));
}

describe('rate limiter scope header', () => {
  beforeEach(() => {
    isAllowed.mockReset();
    isAllowed.mockResolvedValue({ allowed: false, remaining: 0, resetTime: Date.now() + 30_000 });
  });

  it('marks a 429 from the app-wide limiter as global', async () => {
    const response = await appWith(defaultRateLimiter).request('/course');

    expect(response.status).toBe(429);
    expect(response.headers.get('X-RateLimit-Scope')).toBe('global');
    expect(response.headers.get('Retry-After')).toBeTruthy();
  });

  it('marks a 429 from a route limiter as route', async () => {
    const response = await appWith(createRateLimiter({ maxRequests: 5 })).request('/course');

    expect(response.status).toBe(429);
    expect(response.headers.get('X-RateLimit-Scope')).toBe('route');
  });
});

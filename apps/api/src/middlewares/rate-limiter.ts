import {
  DEFAULT_RATE_LIMITER_OPTIONS,
  ERROR_MESSAGES,
  HTTP_STATUS,
  RATE_LIMIT_HEADERS
} from '@api/constants/rate-limiter';

import type { Context, MiddlewareHandler } from 'hono';
import { ErrorCodes } from '@api/utils/errors';
import { RedisRateLimiter, type RateLimitResult } from '@api/utils/redis/limiter';
import { isHlsPathTokenPath } from './cors';
import {
  userKeyGenerator,
  activityRuntimeKeyGenerator,
  endpointKeyGenerator,
  extractClientIp
} from '../utils/redis/key-generators';
import { isActivityContentPath } from '@cio/core/config/activity-content';
import { env } from '@cio/core/config/env';
import { secretsMatch } from '@api/utils/secret-compare';
import { logRedisUnavailableOnce, redis } from '@cio/core/utils/redis/redis';

/** Dashboard SSR and other internal callers authenticate with PRIVATE_SERVER_KEY. */
export function isTrustedServerApiKeyRequest(c: Context): boolean {
  const expectedKey = env.PRIVATE_SERVER_KEY;
  if (!expectedKey) return false;

  const authHeader = c.req.header('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return false;

  return secretsMatch(authHeader.slice('Bearer '.length).trim(), expectedKey);
}

export interface RateLimiterOptions {
  windowMs?: number;
  maxRequests?: number | ((c: any) => number);
  keyGenerator?: (c: any) => string;
  skip?: (c: any) => boolean;
  skipSuccessfulRequests?: boolean;
  skipFailedRequests?: boolean;
  message?: string;
  standardHeaders?: boolean;
  legacyHeaders?: boolean;
  /** Refuse the request with 503 when Redis can't decide, instead of letting it through. */
  failClosed?: boolean;
  /**
   * Sent as `X-RateLimit-Scope` on a 429. `global` means every request from this caller is refused,
   * so the dashboard holds all requests; `route` means only this route is, so it holds none.
   */
  scope?: 'global' | 'route';
}

const defaultOptions: Required<RateLimiterOptions> = {
  ...DEFAULT_RATE_LIMITER_OPTIONS,
  keyGenerator: userKeyGenerator,
  skip: () => false,
  failClosed: false
};

function setRateLimitHeaders(c: Context, maxRequests: number, result: RateLimitResult): void {
  c.header(RATE_LIMIT_HEADERS.LIMIT, maxRequests.toString());
  c.header(RATE_LIMIT_HEADERS.REMAINING, result.remaining.toString());
  c.header(RATE_LIMIT_HEADERS.RESET, new Date(result.resetTime).toISOString());
}

function createRateLimitResponse(
  c: Context,
  message: string,
  result: RateLimitResult,
  includeStandardHeaders: boolean,
  scope: 'global' | 'route'
): Response {
  const retryAfter = Math.ceil((result.resetTime - Date.now()) / 1000);

  if (includeStandardHeaders) {
    c.header(RATE_LIMIT_HEADERS.RETRY_AFTER, retryAfter.toString());
  }

  c.header(RATE_LIMIT_HEADERS.SCOPE, scope);

  return c.json(
    {
      error: ERROR_MESSAGES.RATE_LIMIT_EXCEEDED,
      message,
      retryAfter
    },
    HTTP_STATUS.TOO_MANY_REQUESTS
  );
}

export const createRateLimiter = (options: RateLimiterOptions = {}): MiddlewareHandler => {
  const opts = { ...defaultOptions, ...options };

  return async (c, next) => {
    if (env.NODE_ENV !== 'production' || opts.skip(c)) {
      return await next();
    }

    const maxRequests = typeof opts.maxRequests === 'function' ? opts.maxRequests(c) : opts.maxRequests;
    let result: RateLimitResult;

    // Only the Redis check is guarded, so an error thrown downstream is never read as a Redis failure.
    try {
      const limiter = new RedisRateLimiter(redis, opts.windowMs, maxRequests);
      result = await limiter.isAllowed(opts.keyGenerator(c));
    } catch (error) {
      if (opts.failClosed) {
        logRedisUnavailableOnce('Redis rate limiter unavailable, refusing fail-closed requests', error);
        return c.json(
          {
            success: false,
            error: 'Rate limit could not be checked. Please try again later.',
            code: ErrorCodes.RATE_LIMIT_UNAVAILABLE
          },
          503
        );
      }

      logRedisUnavailableOnce('Redis rate limiter unavailable, allowing requests without rate limiting', error);
      return await next();
    }

    if (opts.standardHeaders) {
      setRateLimitHeaders(c, maxRequests, result);
    }

    if (opts.legacyHeaders) {
      c.header(RATE_LIMIT_HEADERS.LIMIT, maxRequests.toString());
      c.header(RATE_LIMIT_HEADERS.REMAINING, result.remaining.toString());
      c.header(RATE_LIMIT_HEADERS.RESET, Math.ceil(result.resetTime / 1000).toString());
    }

    if (!result.allowed) {
      return createRateLimitResponse(c, opts.message, result, opts.standardHeaders, opts.scope);
    }

    await next();
  };
};

export const createAuthenticationFailureRateLimiter = (options: RateLimiterOptions = {}): MiddlewareHandler => {
  const opts = { ...defaultOptions, ...options };

  return async (c, next) => {
    if (env.NODE_ENV !== 'production' || opts.skip(c)) {
      return await next();
    }

    const maxRequests = typeof opts.maxRequests === 'function' ? opts.maxRequests(c) : opts.maxRequests;
    const limiter = new RedisRateLimiter(redis, opts.windowMs, maxRequests);
    const key = opts.keyGenerator(c);
    let reservation: RateLimitResult;

    try {
      reservation = await limiter.isAllowed(key);

      if (!reservation.allowed) {
        if (opts.standardHeaders) {
          setRateLimitHeaders(c, maxRequests, reservation);
        }

        return createRateLimitResponse(c, opts.message, reservation, opts.standardHeaders, opts.scope);
      }
    } catch (error) {
      logRedisUnavailableOnce('Redis authentication failure limiter unavailable, allowing request', error);

      return await next();
    }

    await next();

    if (c.get('automationKey')) {
      try {
        await limiter.release(key, reservation.reservationId);
      } catch (error) {
        logRedisUnavailableOnce('Redis authentication failure limiter reservation release failed', error);
      }
    }
  };
};

function defaultMaxRequests(c: Context): number {
  // Org lookup runs on every SSR layout load; keep it out of the tight global bucket.
  if (c.req.method === 'GET' && c.req.path === '/organization') return 500;

  return DEFAULT_RATE_LIMITER_OPTIONS.maxRequests;
}

/**
 * Kept out of the app-wide budget so a user who spent it can still end their session. Sign-out has its own
 * limit instead (`signOutRateLimiter`).
 */
const UNLIMITED_AUTH_PATHS = new Set(['/api/auth/get-session', '/api/auth/sign-out']);

function shouldSkipRateLimit(c: Context): boolean {
  if (isTrustedServerApiKeyRequest(c)) return true;

  if (c.req.path.startsWith('/public-api/')) return true;

  if (isHlsPathTokenPath(c.req.path)) return true;

  if (isActivityContentPath(c.req.path)) return true;

  return UNLIMITED_AUTH_PATHS.has(c.req.path);
}

// Default rate limiter middleware with standard configuration
export default createRateLimiter({
  maxRequests: defaultMaxRequests,
  skip: shouldSkipRateLimit,
  scope: 'global'
});

/**
 * Run-time limiter: 60 requests per minute per module try.
 */
export const activityRuntimeRateLimiter = createRateLimiter({
  maxRequests: 60,
  keyGenerator: activityRuntimeKeyGenerator
});

/**
 * Sign-out's own budget, separate from the app-wide one: 20 requests per minute per user, or per IP when signed out.
 */
export const signOutRateLimiter = createRateLimiter({
  maxRequests: 20,
  keyGenerator: endpointKeyGenerator('sign-out')
});

/**
 * Help site "Did this answer your question?" budget: 30 answers per minute per user, or per IP when signed out.
 */
export const kbPageFeedbackRateLimiter = createRateLimiter({
  maxRequests: 30,
  keyGenerator: endpointKeyGenerator('kb-page-feedback')
});

/**
 * Help site Ask AI budget per visitor: 10 questions per minute per IP. Refuses when Redis cannot decide, because each
 * question calls a paid model.
 */
export const kbSiteAskIpRateLimiter = createRateLimiter({
  maxRequests: 10,
  keyGenerator: (c) => `kb_site_ask_ip:${extractClientIp(c)}`,
  failClosed: true,
  scope: 'route'
});

/** Help site Ask AI budget per site: 120 questions per minute across all visitors of one help site. */
export const kbSiteAskSiteRateLimiter = createRateLimiter({
  maxRequests: 120,
  keyGenerator: (c) => `kb_site_ask_site:${c.req.query('siteName') ?? ''}`,
  failClosed: true,
  scope: 'route'
});

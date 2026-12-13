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
import { userKeyGenerator, activityRuntimeKeyGenerator } from '../utils/redis/key-generators';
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
  includeStandardHeaders: boolean
): Response {
  const retryAfter = Math.ceil((result.resetTime - Date.now()) / 1000);

  if (includeStandardHeaders) {
    c.header(RATE_LIMIT_HEADERS.RETRY_AFTER, retryAfter.toString());
  }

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
      return createRateLimitResponse(c, opts.message, result, opts.standardHeaders);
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

        return createRateLimitResponse(c, opts.message, reservation, opts.standardHeaders);
      }
    } catch (error) {
      if (opts.failClosed) {
        logRedisUnavailableOnce('Redis authentication failure limiter unavailable, refusing request', error);

        return c.json(
          {
            success: false,
            error: 'Rate limit could not be checked. Please try again later.',
            code: ErrorCodes.RATE_LIMIT_UNAVAILABLE
          },
          503
        );
      }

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

function shouldSkipRateLimit(c: Context): boolean {
  if (isTrustedServerApiKeyRequest(c)) return true;

  if (c.req.path.startsWith('/public-api/')) return true;

  if (isHlsPathTokenPath(c.req.path)) return true;

  if (isActivityContentPath(c.req.path)) return true;

  return c.req.path === '/api/auth/get-session';
}

// Default rate limiter middleware with standard configuration
export default createRateLimiter({
  maxRequests: defaultMaxRequests,
  skip: shouldSkipRateLimit
});

/**
 * Run-time limiter: 60 requests per minute per module try.
 */
export const activityRuntimeRateLimiter = createRateLimiter({
  maxRequests: 60,
  keyGenerator: activityRuntimeKeyGenerator
});

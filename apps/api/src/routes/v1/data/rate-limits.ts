import { createRateLimiter } from '@api/middlewares/rate-limiter';
import { RedisRateLimiter } from '@api/utils/redis/limiter';
import { ipKeyGenerator } from '@api/utils/redis/key-generators';
import { env } from '@cio/core/config/env';
import { logRedisUnavailableOnce, redis } from '@cio/core/utils/redis/redis';
import { DATA_QUERY_LIMITS } from '@cio/utils/constants/data-query';

const WINDOW_MS = 60_000;
const DOWNLOADS_PER_MINUTE_PER_IP = 30;

const keyId = (c: { get: (name: 'automationKey') => { id: string } | null }) => c.get('automationKey')?.id ?? 'missing-key';
const exportBudgetKey = (id: string) => `data_export:${id}`;

/** Queries, and the export links they create, share the per-key query budget. */
export const dataQueryRateLimit = createRateLimiter({
  windowMs: WINDOW_MS,
  maxRequests: DATA_QUERY_LIMITS.queriesPerMinutePerKey,
  message: 'Too many data queries. Please try again shortly.',
  failClosed: true,
  keyGenerator: (c) => `data_query:${keyId(c)}`
});

/** Exports and export link downloads share the per-key export budget. */
export const dataExportRateLimit = createRateLimiter({
  windowMs: WINDOW_MS,
  maxRequests: DATA_QUERY_LIMITS.exportsPerMinute,
  message: 'Too many data exports. Please try again shortly.',
  failClosed: true,
  keyGenerator: (c) => exportBudgetKey(keyId(c))
});

/** Caps link downloads per address, whatever the token, so guessing costs as much as any other request. */
export const dataExportDownloadIpRateLimit = createRateLimiter({
  windowMs: WINDOW_MS,
  maxRequests: DOWNLOADS_PER_MINUTE_PER_IP,
  message: 'Too many downloads. Please try again shortly.',
  failClosed: true,
  keyGenerator: (c) => `data_export_download:${ipKeyGenerator(c)}`
});

export type ExportBudgetCheck = { allowed: true } | { allowed: false; retryAfterSeconds: number } | { unavailable: true };

/**
 * Counts a link download against its key's export budget, the same one POST /export uses. Like the middleware, it
 * only counts in production, and refuses when Redis cannot decide.
 */
export async function takeDataExportBudget(keyIdValue: string): Promise<ExportBudgetCheck> {
  if (env.NODE_ENV !== 'production') return { allowed: true };

  try {
    const limiter = new RedisRateLimiter(redis, WINDOW_MS, DATA_QUERY_LIMITS.exportsPerMinute);
    const result = await limiter.isAllowed(exportBudgetKey(keyIdValue));
    if (result.allowed) return { allowed: true };

    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((result.resetTime - Date.now()) / 1000)) };
  } catch (error) {
    logRedisUnavailableOnce('Redis data export budget unavailable, refusing the download', error);
    return { unavailable: true };
  }
}

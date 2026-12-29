/**
 * Key generation utilities for rate limiting
 * These functions help create consistent and secure rate limit keys
 */

import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';

function normalizeIp(value: string | null | undefined): string | null {
  const ip = value?.trim();

  if (!ip) return null;

  return ip.startsWith('::ffff:') ? ip.slice('::ffff:'.length) : ip;
}

/**
 * Extract real client IP address considering various proxy headers
 */
export const extractClientIp = (c: Context): string => {
  // Priority order (most trusted first):
  // 1. CF-Connecting-IP (Cloudflare)
  // 2. X-Real-IP (nginx)
  // 3. X-Forwarded-For (standard, but can be spoofed)
  // 4. Connection IP (least reliable)

  const cfConnectingIp = normalizeIp(c.req.header('cf-connecting-ip'));
  const realIp = normalizeIp(c.req.header('x-real-ip'));
  const forwardedFor = c.req.header('x-forwarded-for');
  const connInfo = getConnInfo(c);
  const remoteAddress = normalizeIp(connInfo.remote.address);

  if (cfConnectingIp) {
    return cfConnectingIp;
  }

  if (realIp) {
    return realIp;
  }

  if (forwardedFor) {
    // x-forwarded-for can contain multiple IPs: "client, proxy1, proxy2"
    // The first IP is usually the original client
    return normalizeIp(forwardedFor.split(',')[0]) ?? 'unknown';
  }

  if (remoteAddress) {
    return remoteAddress;
  }

  // Fallback - this might be a proxy IP
  return 'unknown';
};

/**
 * Generate rate limit key for authenticated users
 */
export const userKeyGenerator = (c: Context): string => {
  const user = c.get('user'); // Already extracted by global middleware

  if (user?.id) {
    return `user:${user.id}`;
  }

  // No valid auth, fall back to IP
  return `ip:${extractClientIp(c)}`;
};

/**
 * Generate rate limit key for API keys
 */
export const apiKeyGenerator = (c: Context): string => {
  const apiKey = c.req.header('X-API-Key');

  if (apiKey) {
    return `api:${apiKey}`;
  }

  // Fallback to IP if no API key
  return `ip:${extractClientIp(c)}`;
};

export const publicApiKeyGenerator = (c: Context): string => {
  const automationKey = c.get('automationKey') as { id: string } | undefined;

  if (automationKey?.id) {
    return `automation_key:${automationKey.id}`;
  }

  return `ip:${extractClientIp(c)}`;
};

export const publicApiFailedAuthKeyGenerator = (c: Context): string => {
  return `public_api_failed_auth:${extractClientIp(c)}`;
};

/**
 * Generate rate limit key based on IP only
 */
export const ipKeyGenerator = (c: Context): string => {
  return `ip:${extractClientIp(c)}`;
};

/**
 * Rate limit key for SCORM run-time commits: one bucket per verified learner
 * try. Falls back to IP only when claims are missing so rotating raw tokens
 * cannot create fresh buckets.
 */
export const activityRuntimeKeyGenerator = (c: Context): string => {
  const claims = c.get('runtimeClaims') as { sub?: string; att?: string; unit?: string } | undefined;
  const ip = extractClientIp(c);
  if (claims?.sub) {
    const tryId = claims.att ?? claims.unit ?? 'preview';

    return `activity-runtime:${claims.sub}:${tryId}:ip:${ip}`;
  }

  return `activity-runtime:unverified:ip:${ip}`;
};

/**
 * Generate rate limit key for specific endpoints
 */
export const endpointKeyGenerator =
  (endpoint: string) =>
  (c: Context): string => {
    const baseKey = userKeyGenerator(c);
    return `${baseKey}:${endpoint}`;
  };

// ─── Agent Document Keys ─────────────────────────────────────────────────────

/**
 * Redis key for storing extracted document text from AI assistant uploads.
 * TTL: 3600 seconds (1 hour).
 */
export const agentDocumentKey = (documentId: string): string => {
  return `agent:document:${documentId}`;
};

/**
 * Rate limit key for agent chat endpoint (per-user).
 */
export const agentChatKeyGenerator = (c: Context): string => {
  const baseKey = userKeyGenerator(c);
  return `${baseKey}:agent:chat`;
};

// ─── Dashboard / analytics cache ─────────────────────────────────────────────

/**
 * Redis key for `getStudentLoginActivity` (day-of-week chart per org and window).
 * Value: JSON array `{ day, count }[]`. TTL: 24h.
 */
export function dashLoginActivityKey(orgId: string, days: number): string {
  return `dash:login-activity:v2:${orgId}:${days}`;
}

/**
 * Rate limit key for agent upload endpoint (per-user).
 */
export const agentUploadKeyGenerator = (c: Context): string => {
  const baseKey = userKeyGenerator(c);
  return `${baseKey}:agent:upload`;
};

/**
 * Redis keys for marketing read endpoints (landing-stats, funnel,
 * country breakdown, popular types, top courses). Value: JSON.
 */
export function marketingKey(route: string, orgId: string, days: number, extra?: string): string {
  const suffix = extra ? `:${extra}` : '';
  return `marketing:${route}:${orgId}:${days}${suffix}`;
}

/** TTL for marketing caches (10 min). */
export const MARKETING_TTL_SECONDS = 600;

/** Redis key for whether an organization's help site has a page anyone can read. Value: `{ data, generatedAt }`. */
export function orgHelpSitePublicKey(orgId: string): string {
  return `org-site:help-site:public:${orgId}`;
}

/** TTL for the help site public-page flag (5 min): a newly published or unpublished page shows within that. */
export const ORG_HELP_SITE_PUBLIC_TTL_SECONDS = 300;

/**
 * Redis key for one public API analytics section, e.g. `public-api:analytics:traffic:{orgId}:30`.
 * Value: `{ data, generatedAt }`. TTL: `PUBLIC_API_ANALYTICS_TTL_SECONDS`, or 24h for login activity.
 */
export function publicApiAnalyticsKey(section: string, ...parts: Array<string | number>): string {
  return ['public-api:analytics', section, ...parts].join(':');
}

export const PUBLIC_API_ANALYTICS_TTL_SECONDS = 600;
export const PUBLIC_API_LOGIN_ACTIVITY_TTL_SECONDS = 86_400;

/**
 * Redis key for a course's cached content structure (sections, lessons, exercises; no
 * per-student completion). `version` is `getCourseContentVersion`'s stamp, so an edit to the
 * course changes the key instead of waiting on the TTL. Value: `{ data, generatedAt }`.
 */
export function courseContentStructureKey(courseId: string, version: string): string {
  return `course-content:structure:${courseId}:${version}`;
}

/** Safety-net TTL for the course content structure cache (1h); the version in the key is what actually invalidates it. */
export const COURSE_CONTENT_STRUCTURE_TTL_SECONDS = 3600;

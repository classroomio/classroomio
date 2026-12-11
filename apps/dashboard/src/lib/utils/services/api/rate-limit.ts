import { writable } from 'svelte/store';

const DEFAULT_RETRY_AFTER_MS = 60_000;
const MAX_RETRY_AFTER_MS = 10 * 60_000;

/** Epoch ms until which the browser holds every API request, or null when requests may go out. */
export const rateLimitedUntil = writable<number | null>(null);

/**
 * Paths sent even while requests are held: the API never rate-limits get-session, and a sign-out must reach the
 * server so the session ends there too.
 */
const NEVER_HELD_PATH_SUFFIXES = ['/api/auth/get-session', '/api/auth/sign-out'];

/** Matches `scope: 'global'` on the API's app-wide limiter in apps/api/src/middlewares/rate-limiter.ts. */
const GLOBAL_SCOPE = 'global';

let blockedUntil = 0;
let releaseTimer: ReturnType<typeof setTimeout> | undefined;

function parseRetryAfterMs(response: Response): number {
  const header = response.headers.get('Retry-After');
  if (!header) return DEFAULT_RETRY_AFTER_MS;

  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
  }

  const retryDate = Date.parse(header);
  if (Number.isFinite(retryDate)) {
    return Math.min(Math.max(retryDate - Date.now(), 1000), MAX_RETRY_AFTER_MS);
  }

  return DEFAULT_RETRY_AFTER_MS;
}

/**
 * Milliseconds left before requests may go out again, or 0 when they may go out now.
 */
export function getRateLimitRemainingMs(): number {
  return Math.max(0, blockedUntil - Date.now());
}

export function isRateLimited(): boolean {
  return getRateLimitRemainingMs() > 0;
}

/**
 * Holds every browser API request until the server's `Retry-After` has passed.
 * @param response A 429 response from the API.
 */
export function holdRequestsAfter(response: Response) {
  if (typeof window === 'undefined') return;

  const until = Date.now() + parseRetryAfterMs(response);
  if (until <= blockedUntil) return;

  blockedUntil = until;
  rateLimitedUntil.set(until);

  clearTimeout(releaseTimer);
  releaseTimer = setTimeout(() => {
    blockedUntil = 0;
    rateLimitedUntil.set(null);
  }, until - Date.now());
}

/**
 * A 429 answered locally while requests are held, in the shape the API's rate limiter returns.
 */
export function createHeldResponse(): Response {
  const retryAfter = Math.ceil(getRateLimitRemainingMs() / 1000);

  return new Response(
    JSON.stringify({
      error: 'Too Many Requests',
      message: 'Rate limit exceeded. Please try again later.',
      retryAfter
    }),
    {
      status: 429,
      statusText: 'Too Many Requests',
      headers: { 'Content-Type': 'application/json', 'Retry-After': String(retryAfter) }
    }
  );
}

function isNeverHeldPath(input: RequestInfo | URL): boolean {
  const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

  try {
    const pathname = new URL(rawUrl, 'http://placeholder').pathname;

    return NEVER_HELD_PATH_SUFFIXES.some((suffix) => pathname.endsWith(suffix));
  } catch {
    return false;
  }
}

function isGlobalRateLimit(response: Response): boolean {
  return response.status === 429 && response.headers.get('X-RateLimit-Scope') === GLOBAL_SCOPE;
}

/**
 * `fetch` for browser API calls: answers locally while requests are held, and starts the hold when the API's
 * app-wide limiter answers 429. A 429 from a single route's limiter only fails that request.
 */
export async function rateLimitedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (typeof window !== 'undefined' && isRateLimited() && !isNeverHeldPath(input)) {
    return createHeldResponse();
  }

  const response = await fetch(input, init);
  if (isGlobalRateLimit(response)) {
    holdRequestsAfter(response);
  }

  return response;
}

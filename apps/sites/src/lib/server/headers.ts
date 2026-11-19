import { SITES_FALLBACK_HEADER } from '@cio/utils/functions';

export const PUBLIC_CACHE_CONTROL = 'public, s-maxage=60, stale-while-revalidate=600';
export const PRIVATE_CACHE_CONTROL = 'private, no-store';

export function fallbackResponse(): Response {
  return new Response(null, {
    status: 404,
    headers: { [SITES_FALLBACK_HEADER]: '1', 'cache-control': PRIVATE_CACHE_CONTROL }
  });
}

export function redirectResponse(status: 301 | 302, location: string, cacheable: boolean): Response {
  return new Response(null, {
    status,
    headers: { location, 'cache-control': cacheable ? PUBLIC_CACHE_CONTROL : PRIVATE_CACHE_CONTROL }
  });
}

/**
 * Re-wraps a response with a new status and header overrides. SvelteKit's `setHeaders` cannot change the status, and
 * the not-found page must answer 404.
 */
export function withStatusAndHeaders(response: Response, status: number, headers: Record<string, string>): Response {
  const next = new Response(response.body, { status, statusText: response.statusText, headers: response.headers });

  for (const [name, value] of Object.entries(headers)) next.headers.set(name, value);

  return next;
}

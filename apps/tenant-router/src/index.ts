/**
 * @cio/tenant-router — Cloudflare Worker that fronts every browser-facing host.
 *
 * Routes (see wrangler.toml):
 *   - *.myclassroomio.com/*         — free-tier tenant sites (acme.myclassroomio.com)
 *   - myclassroomio.com/*           — apex (301 → classroomio.com)
 *   - app.classroomio.com/*         — admin dashboard
 *   - embed.classroomio.com/*       — public embed widgets (`/{name}` → R2 `assets`)
 *   - <BYOD>/*                      — customer-owned domains via Cloudflare for SaaS
 *
 * Per request, the Worker decides upstream by path:
 *   - /hls/{assetId}/*  → served by the Worker from R2 (no Render hop). The
 *                         path is HMAC-validated against the `cio_hls` cookie
 *                         the API issued. Bytes flow Browser → CF Worker → R2,
 *                         which keeps R2's free-egress story intact for video.
 *   - /proxy/*          → API service (strips the /proxy prefix, forwards the rest)
 *   - org-site paths    → apps/sites (see below), when SITES_UPSTREAM_HOST is set
 *   - /api/auth/*       → API service (forwarded as-is, no prefix strip)
 *   - else              → Dashboard service
 *
 * Published org sites live in apps/sites. On an org host (anything but ADMIN_HOST), GET and HEAD requests whose first
 * path segment the platform does not reserve, plus `/_site/*`, `/_site-preview/*`, `/_site-embed/*`, `/sitemap.xml`
 * and `/robots.txt`, go to apps/sites first. The Worker cannot tell whether an org has a published site, so apps/sites
 * answers 404 with `x-cio-site-fallback` when it has none and the Worker retries the same request on the dashboard.
 * The home page of a visitor with a platform session cookie stays on the dashboard so its signed-in redirect works.
 *
 * The `/proxy` prefix is the same-origin escape hatch used by the
 * dashboard's browser code so its auth cookies stay host-only while still
 * reaching the API. Any path after `/proxy` is the real API path on the
 * Hono server — e.g. `/proxy/api/auth/sign-in/email` strips to
 * `/api/auth/sign-in/email`, which is where Better Auth is mounted.
 *
 * `/api/auth/*` is forwarded directly because Better Auth's oAuthProxy
 * plugin generates absolute redirect URLs like
 * `<tenant>/api/auth/oauth-proxy-callback?...` (no /proxy prefix — the
 * plugin only knows Better Auth's basePath, not our Worker convention).
 * The dashboard has its own SvelteKit routes under `/api/*` (e.g.
 * `/api/polar/*`) so we narrow the auth carve-out to `/api/auth/*` only.
 *
 * The Worker preserves the original Host as X-Forwarded-Host so the
 * dashboard (SvelteKit adapter-node `HOST_HEADER`) and Better Auth see the
 * host the browser actually called. Auth cookies are emitted without a
 * Domain attribute upstream, so they scope host-only on every domain.
 */

import { shouldFallBackToDashboard, shouldTrySites } from './sites-routing';
import { embedResponseHeaders, injectApiUrl, needsApiUrlInjection, resolveEmbedObjectKey } from './embed-assets';
import {
  contentDomainOf,
  forwardActivityToApiUpstream,
  handleActivityContentRequest,
  hostnameFromHost,
  isActivityContentPath,
  isActivityPlayerOrRuntimePath,
  isContentHost
} from './activity-content';

interface Env {
  DASHBOARD_UPSTREAM_HOST: string;
  API_UPSTREAM_HOST: string;
  /** `.onrender.com` host of apps/sites. Unset keeps every org host on the dashboard. */
  SITES_UPSTREAM_HOST?: string;
  APEX_REDIRECT_TARGET: string;
  /** Hostname that serves embed widget assets from R2 (e.g. embed.classroomio.com). */
  EMBED_HOST: string;
  /** Hostname of the admin dashboard (e.g. app.classroomio.com); serves OAuth discovery documents from the API. */
  ADMIN_HOST: string;
  /** Hostname that fronts the remote MCP endpoint (e.g. mcp.classroomio.com). */
  MCP_HOST: string;
  /** Public API origin injected into embed scripts (e.g. https://api.classroomio.com). */
  API_URL: string;
  /** HMAC-SHA256 secret shared with the API to sign cio_hls tokens. */
  HLS_SIGNING_SECRET: string;
  /** HMAC-SHA256 secret shared with the API to sign activity content tokens. */
  ACTIVITY_SIGNING_SECRET: string;
  /** Registrable content domain (e.g. cio-content.example.com). */
  SCORM_CONTENT_DOMAIN?: string;
  /** R2 bucket binding for the videos bucket (HLS manifests + segments + audio). */
  VIDEOS_BUCKET: R2Bucket;
  /** R2 bucket binding for static assets (embed scripts under `embeds/`). */
  ASSETS_BUCKET: R2Bucket;
  /** R2 bucket binding for the private scorm bucket (extracted package files). */
  SCORM_BUCKET: R2Bucket;
}

// PostHog first-party proxy: requests to /ingest/* are forwarded to PostHog EU.
// This makes PostHog cookies first-party (set on the org's domain, not eu.i.posthog.com),
// eliminating the "third-party cookie" Lighthouse Best Practices deduction.
const POSTHOG_INGEST_PREFIX = '/ingest';
const POSTHOG_UPSTREAM = 'eu.i.posthog.com';

const PROXY_PREFIX = '/proxy';
const AUTH_PREFIX = '/api/auth';
const MCP_PREFIX = '/mcp';
const WELL_KNOWN_PREFIX = '/.well-known/';
const OAUTH_DISCOVERY_PREFIX = `${WELL_KNOWN_PREFIX}oauth-`;
const HLS_PREFIX = '/hls/';
const SITES_IMMUTABLE_PREFIX = '/_site/app/immutable/';
const PROXY_HLS_PREFIX = '/proxy/hls/';
const HLS_COOKIE_NAME = 'cio_hls';

const HLS_CONTENT_TYPES: Record<string, string> = {
  m3u8: 'application/vnd.apple.mpegurl',
  ts: 'video/mp2t',
  m4s: 'video/iso.segment',
  mp4: 'video/mp4',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png'
};

function contentTypeFor(path: string): string {
  const dot = path.lastIndexOf('.');
  if (dot === -1) return 'application/octet-stream';
  const ext = path.slice(dot + 1).toLowerCase();
  return HLS_CONTENT_TYPES[ext] ?? 'application/octet-stream';
}

function base64UrlDecode(input: string): Uint8Array {
  const padded = input.replaceAll('-', '+').replaceAll('_', '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

  return bytes;
}

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);

  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;

  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);

  return diff === 0;
}

async function hmacSha256Base64Url(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));

  return base64UrlEncodeBytes(new Uint8Array(sig));
}

function readCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;

  for (const piece of cookieHeader.split(';')) {
    const eq = piece.indexOf('=');
    if (eq === -1) continue;

    const key = piece.slice(0, eq).trim();
    if (key === name) return piece.slice(eq + 1).trim();
  }

  return null;
}

interface VerifiedHlsToken {
  assetId: string;
  expSeconds: number;
}

async function verifyHlsToken(token: string, secret: string): Promise<VerifiedHlsToken | null> {
  const dot = token.indexOf('.');
  if (dot === -1) return null;

  const payload = token.slice(0, dot);
  const signature = token.slice(dot + 1);

  const expected = await hmacSha256Base64Url(secret, payload);
  if (!timingSafeEqual(expected, signature)) return null;

  let decoded: { aid?: string; exp?: number };
  try {
    decoded = JSON.parse(new TextDecoder().decode(base64UrlDecode(payload)));
  } catch {
    return null;
  }

  if (typeof decoded.aid !== 'string' || typeof decoded.exp !== 'number') return null;
  if (decoded.exp <= Math.floor(Date.now() / 1000)) return null;

  return { assetId: decoded.aid, expSeconds: decoded.exp };
}

async function handleEmbedAssetRequest(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Max-Age': '86400'
      }
    });
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const url = new URL(request.url);
  const objectKey = await resolveEmbedObjectKey(url, env.ASSETS_BUCKET);
  if (!objectKey) {
    return new Response('Not Found', { status: 404 });
  }

  const object =
    request.method === 'HEAD' ? await env.ASSETS_BUCKET.head(objectKey) : await env.ASSETS_BUCKET.get(objectKey);

  if (!object) {
    return new Response('Not Found', { status: 404 });
  }

  const headers = embedResponseHeaders(objectKey);

  if ('writeHttpMetadata' in object) {
    object.writeHttpMetadata(headers);
  }

  const injectApi = needsApiUrlInjection(objectKey) && env.API_URL;

  if (request.method === 'HEAD') {
    if (!injectApi && object.size != null) {
      headers.set('Content-Length', String(object.size));
    }

    return new Response(null, { status: 200, headers });
  }

  if (injectApi) {
    const rawBody = await (object as R2ObjectBody).text();
    const body = injectApiUrl(rawBody, objectKey, env.API_URL);
    headers.delete('Content-Length');

    return new Response(body, { status: 200, headers });
  }

  if (object.size != null) {
    headers.set('Content-Length', String(object.size));
  }

  return new Response((object as R2ObjectBody).body, { status: 200, headers });
}

async function handleHlsRequest(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS' && /^\/(proxy\/)?hls\/[^/]+\/t\/[^/]+\//.test(new URL(request.url).pathname)) {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, Range',
        'Access-Control-Max-Age': '600'
      }
    });
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const url = new URL(request.url);
  // path is `/hls/{assetId}/...`
  const tail = url.pathname.slice(HLS_PREFIX.length);
  const slash = tail.indexOf('/');
  if (slash === -1) return new Response('Not Found', { status: 404 });

  const assetId = tail.slice(0, slash);
  let relativePath = tail.slice(slash + 1);
  let pathToken: string | null = null;
  if (relativePath.startsWith('t/')) {
    const tokenEnd = relativePath.indexOf('/', 2);
    if (tokenEnd !== -1) {
      pathToken = relativePath.slice(2, tokenEnd);
      relativePath = relativePath.slice(tokenEnd + 1);
    }
  }
  if (!assetId || !relativePath) return new Response('Not Found', { status: 404 });
  if (relativePath.includes('..')) return new Response('Bad Request', { status: 400 });

  const errorHeaders: Record<string, string> = pathToken ? { 'Access-Control-Allow-Origin': '*' } : {};
  const token = pathToken ?? readCookie(request.headers.get('cookie'), `${HLS_COOKIE_NAME}_${assetId}`);
  if (!token) return new Response('Unauthorized', { status: 401, headers: errorHeaders });

  const verified = await verifyHlsToken(token, env.HLS_SIGNING_SECRET);
  if (!verified) return new Response('Unauthorized', { status: 401, headers: errorHeaders });
  if (verified.assetId !== assetId) return new Response('Forbidden', { status: 403, headers: errorHeaders });

  const objectKey = `${assetId}/${relativePath}`;
  const object =
    request.method === 'HEAD' ? await env.VIDEOS_BUCKET.head(objectKey) : await env.VIDEOS_BUCKET.get(objectKey);

  if (!object) return new Response('Not Found', { status: 404 });

  const headers = new Headers();
  headers.set('Content-Type', contentTypeFor(relativePath));
  if (pathToken) headers.set('Access-Control-Allow-Origin', '*');
  // Only `master.m3u8` is mutable — it gets patched when a p1080 rendition is
  // added later, so it stays short-lived. Variant/media playlists and segments
  // are write-once per assetId/path and never change, so cache them immutably.
  const isMutableManifest = relativePath.endsWith('master.m3u8');
  if (pathToken) {
    const remainingSeconds = Math.max(0, verified.expSeconds - Math.floor(Date.now() / 1000));
    const maxAge = Math.min(remainingSeconds, isMutableManifest ? 10 : 31536000);
    headers.set('Cache-Control', `private, max-age=${maxAge}`);
  } else {
    headers.set('Cache-Control', isMutableManifest ? 'private, max-age=10' : 'private, max-age=31536000, immutable');
  }
  if ('writeHttpMetadata' in object) {
    object.writeHttpMetadata(headers);
  }
  if (object.size != null) headers.set('Content-Length', String(object.size));

  if (request.method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }

  // R2Object#body is a ReadableStream; pass through directly.
  return new Response((object as R2ObjectBody).body, { status: 200, headers });
}

function isMcpHostPath(pathname: string): boolean {
  return (
    pathname === '/' ||
    pathname === MCP_PREFIX ||
    pathname.startsWith(`${MCP_PREFIX}/`) ||
    pathname.startsWith(WELL_KNOWN_PREFIX)
  );
}

async function forwardToUpstream(
  request: Request,
  originalHost: string,
  upstreamHost: string,
  upstreamPath: string,
  cf?: RequestInitCfProperties
): Promise<Response> {
  const upstreamUrl = new URL(request.url);
  upstreamUrl.protocol = 'https:';
  upstreamUrl.host = upstreamHost;
  upstreamUrl.pathname = upstreamPath;

  const upstreamHeaders = new Headers(request.headers);
  upstreamHeaders.set('host', upstreamHost);
  upstreamHeaders.set('x-forwarded-host', originalHost);
  upstreamHeaders.set('x-forwarded-proto', 'https');

  const clientIp = request.headers.get('cf-connecting-ip');
  if (clientIp) {
    upstreamHeaders.set('x-forwarded-for', clientIp);
  }

  return fetch(upstreamUrl.toString(), {
    method: request.method,
    headers: upstreamHeaders,
    body: request.body,
    redirect: 'manual',
    cf
  });
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const originalHost = request.headers.get('host') ?? url.host;

    // Apex on myclassroomio.com → permanent redirect to marketing apex.
    if (originalHost === 'myclassroomio.com') {
      const target = new URL(env.APEX_REDIRECT_TARGET);
      target.pathname = url.pathname;
      target.search = url.search;
      return Response.redirect(target.toString(), 301);
    }

    // Public embed scripts — served from the R2 `assets` bucket (no Render hop).
    if (originalHost === env.EMBED_HOST) {
      if (url.pathname === '/') {
        return Response.redirect(env.APEX_REDIRECT_TARGET, 301);
      }

      return handleEmbedAssetRequest(request, env);
    }

    const contentDomain = contentDomainOf(env);
    const contentHostname = hostnameFromHost(originalHost);

    // Package files are served only from the content domain. A content path on
    // any other host is rejected here so it never reaches an upstream.
    if (isActivityContentPath(url.pathname)) {
      if (!isContentHost(contentHostname, contentDomain)) {
        return new Response('Not Found', { status: 404 });
      }

      return handleActivityContentRequest(request, env, Date.now(), ctx);
    }

    // The content host serves only player, run-time and content paths. Player
    // and run-time traffic is forwarded to the API upstream; everything else
    // on this host does not exist.
    if (isContentHost(contentHostname, contentDomain)) {
      if (isActivityPlayerOrRuntimePath(url.pathname)) {
        return forwardActivityToApiUpstream(request, env, originalHost);
      }

      return new Response('Not Found', { status: 404 });
    }

    const isMcpHost = originalHost === env.MCP_HOST;

    if (isMcpHost && !isMcpHostPath(url.pathname)) {
      return new Response('Not found', { status: 404 });
    }

    // HLS playback served directly from R2 — Render is never in the bytestream.
    // Accept both `/hls/{assetId}/...` and `/proxy/hls/{assetId}/...` so the
    // dashboard can construct URLs from the same `/proxy`-prefixed API base
    // it uses for every other request — we just strip the prefix here.
    if (url.pathname.startsWith(PROXY_HLS_PREFIX)) {
      url.pathname = url.pathname.slice(PROXY_PREFIX.length);
      return handleHlsRequest(new Request(url, request), env);
    }
    if (url.pathname.startsWith(HLS_PREFIX)) {
      return handleHlsRequest(request, env);
    }

    // PostHog first-party proxy — strip /ingest prefix and forward to PostHog EU.
    if (url.pathname === POSTHOG_INGEST_PREFIX || url.pathname.startsWith(`${POSTHOG_INGEST_PREFIX}/`)) {
      const phUrl = new URL(request.url);
      phUrl.protocol = 'https:';
      phUrl.host = POSTHOG_UPSTREAM;
      phUrl.pathname = url.pathname.slice(POSTHOG_INGEST_PREFIX.length) || '/';
      return fetch(phUrl.toString(), {
        method: request.method,
        headers: request.headers,
        body: request.body
      });
    }

    const isProxiedApiCall = url.pathname === PROXY_PREFIX || url.pathname.startsWith(`${PROXY_PREFIX}/`);
    const isDirectAuthCall = url.pathname === AUTH_PREFIX || url.pathname.startsWith(`${AUTH_PREFIX}/`);
    const isOAuthDiscoveryCall = originalHost === env.ADMIN_HOST && url.pathname.startsWith(OAUTH_DISCOVERY_PREFIX);
    const isApiCall = isProxiedApiCall || isDirectAuthCall || isMcpHost || isOAuthDiscoveryCall;

    const triesSites =
      !isApiCall &&
      shouldTrySites({
        host: originalHost,
        adminHost: env.ADMIN_HOST,
        sitesUpstreamHost: env.SITES_UPSTREAM_HOST,
        method: request.method,
        pathname: url.pathname,
        cookieHeader: request.headers.get('cookie')
      });

    if (triesSites) {
      const isSitesImmutableAsset = url.pathname.startsWith(SITES_IMMUTABLE_PREFIX);
      const sitesResponse = await forwardToUpstream(
        request,
        originalHost,
        env.SITES_UPSTREAM_HOST!,
        url.pathname,
        isSitesImmutableAsset ? { cacheEverything: true } : undefined
      );

      if (isSitesImmutableAsset) {
        const response = new Response(sitesResponse.body, sitesResponse);
        response.headers.set('Cache-Control', sitesResponse.ok ? 'public, max-age=31536000, immutable' : 'no-store');
        return response;
      }

      if (!shouldFallBackToDashboard(url.pathname, sitesResponse)) return sitesResponse;

      await sitesResponse.body?.cancel();
    }

    const upstreamHost = isApiCall ? env.API_UPSTREAM_HOST : env.DASHBOARD_UPSTREAM_HOST;
    const upstreamPath = isProxiedApiCall
      ? url.pathname.slice(PROXY_PREFIX.length) || '/'
      : isMcpHost && url.pathname === '/'
        ? MCP_PREFIX
        : url.pathname;
    const isOrgSiteOgImage = isProxiedApiCall && upstreamPath.startsWith('/org-site/og/');

    // SvelteKit's immutable chunk filenames include a content hash, so they are
    // safe to cache at the edge forever. `cf.cacheEverything` is what actually
    // populates Cloudflare's edge cache for this subrequest — setting a
    // `Cache-Control` header on the response alone does NOT, so without this a
    // cold browser cache (new device, or post-deploy hash change) stampedes the
    // origin for every chunk.
    //
    // Deliberately NO `cacheTtl`: it caches the response "regardless of what
    // headers are seen on the response", which includes 404s and 5xx. A chunk
    // request that lands on a draining instance mid-deploy would then be pinned
    // as missing for a year, breaking every page that needs it. Both upstreams
    // already send the right thing on success (`immutable` for chunks,
    // `max-age=3600` for OG images) and something short or absent on failure,
    // so honoring origin headers gives us edge caching without pinning errors.
    const isImmutableAsset = url.pathname.startsWith('/_app/immutable/');
    const shouldEdgeCache = isImmutableAsset || isOrgSiteOgImage;

    const upstreamResponse = await forwardToUpstream(
      request,
      originalHost,
      upstreamHost,
      upstreamPath,
      shouldEdgeCache ? { cacheEverything: true } : undefined
    );

    if (isImmutableAsset) {
      const response = new Response(upstreamResponse.body, upstreamResponse);
      // Only a real chunk is immutable. Telling the browser to keep a 404 for a
      // year is unrecoverable without a hard reload.
      response.headers.set('Cache-Control', upstreamResponse.ok ? 'public, max-age=31536000, immutable' : 'no-store');
      return response;
    }

    if (isOrgSiteOgImage && upstreamResponse.ok) {
      const response = new Response(upstreamResponse.body, upstreamResponse);
      response.headers.set('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
      return response;
    }

    return upstreamResponse;
  }
} satisfies ExportedHandler<Env>;

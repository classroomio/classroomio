const FIRST_PARTY_PLUGIN_ID_PREFIX = 'com.classroomio.';
const MAX_MANIFEST_CACHE_ENTRIES = 256;

const PLUGIN_MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm'
};

export interface PluginAssetManifest {
  id?: string;
  networkAccess?: {
    allowedDomains?: string[];
  };
  runtime?: {
    allowUnsafeEval?: boolean;
  };
}

export interface PluginAssetEnv {
  PLUGIN_ASSET_HOST?: string;
  PLUGINS_BUCKET?: R2Bucket;
}

export interface ParsedPluginAssetPath {
  pluginId: string;
  version: string;
  digest: string;
  assetPath: string;
  objectKey: string;
}

const manifestCache = new Map<string, PluginAssetManifest | null>();

function fnv1a32Hex(input: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }

  return hash.toString(16).padStart(8, '0');
}

// Keep in sync with packages/utils/src/validation/plugin/isolation.ts (worker bundle stays dependency-free).
export function getPluginSubdomainLabel(pluginId: string): string {
  const hashSuffix = `${fnv1a32Hex(pluginId, 0x811c9dc5)}${fnv1a32Hex(pluginId, 0x9e3779b1)}`;
  const normalizedPrefix = pluginId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 62 - hashSuffix.length)
    .replace(/-+$/g, '');

  return `${normalizedPrefix || 'plugin'}-${hashSuffix}`;
}

export function isPluginAssetHost(hostHeader: string, pluginAssetHost?: string): boolean {
  if (!pluginAssetHost) return false;

  const hostWithoutPort = hostHeader.split(':')[0].toLowerCase();
  const baseHost = pluginAssetHost.split(':')[0].toLowerCase();
  if (!hostWithoutPort || !baseHost) return false;

  return hostWithoutPort === baseHost || hostWithoutPort.endsWith(`.${baseHost}`);
}

export function parsePluginAssetPath(pathname: string): ParsedPluginAssetPath | null {
  const trimmed = pathname.replace(/^\/+/, '');
  const parts = trimmed.split('/');
  if (parts.length < 4) return null;

  let pluginId: string;
  let version: string;
  let digest: string;
  let assetPath: string;
  try {
    pluginId = decodeURIComponent(parts[0]);
    version = decodeURIComponent(parts[1]);
    digest = decodeURIComponent(parts[2]);
    assetPath = parts.slice(3).map(decodeURIComponent).join('/');
  } catch {
    return null;
  }

  if (!/^[a-z0-9]+(\.[a-z0-9_-]+)+$/.test(pluginId)) return null;

  if (!version || version.length > 64 || version.includes('..') || version.includes('/') || version.includes('\0')) {
    return null;
  }

  if (!/^sha256-[0-9a-f]{64}$/.test(digest)) return null;

  if (!assetPath || assetPath.startsWith('/') || assetPath.includes('\0')) return null;

  const segments = assetPath.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return null;
  }

  return {
    pluginId,
    version,
    digest,
    assetPath,
    objectKey: `${pluginId}/${version}/${digest}/${assetPath}`
  };
}

function contentTypeForAssetPath(assetPath: string): string {
  const lastDot = assetPath.lastIndexOf('.');
  if (lastDot === -1) return 'application/octet-stream';

  const ext = assetPath.slice(lastDot).toLowerCase();

  return PLUGIN_MIME_MAP[ext] ?? 'application/octet-stream';
}

export function buildEdgePluginCsp(manifest?: PluginAssetManifest | null, pluginId?: string): string {
  const allowedConnectOrigins: string[] = [];

  for (const item of manifest?.networkAccess?.allowedDomains ?? []) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    try {
      const parsed = new URL(trimmed);
      const hasValidHostname = /^[a-zA-Z0-9.-]+$/.test(parsed.hostname);
      if (
        parsed.protocol === 'https:' &&
        hasValidHostname &&
        parsed.origin === trimmed.replace(/\/$/, '') &&
        parsed.pathname === '/' &&
        !parsed.username &&
        !parsed.password
      ) {
        allowedConnectOrigins.push(parsed.origin);
      }
    } catch {
      continue;
    }
  }

  const connectSrc =
    allowedConnectOrigins.length > 0 ? `'self' ${Array.from(new Set(allowedConnectOrigins)).join(' ')}` : "'none'";
  const effectivePluginId = pluginId ?? manifest?.id;
  const allowsDynamicScriptExecution =
    manifest?.runtime?.allowUnsafeEval === true && Boolean(effectivePluginId?.startsWith(FIRST_PARTY_PLUGIN_ID_PREFIX));
  const scriptSrc = allowsDynamicScriptExecution
    ? `'self' 'unsafe-eval' ${Array.from(new Set(allowedConnectOrigins)).join(' ')}`.trim()
    : "'self'";

  return `default-src 'self'; connect-src ${connectSrc}; img-src 'self' data: https: blob:; script-src ${scriptSrc}; worker-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.loom.com; object-src 'none'; form-action 'none'; base-uri 'none';`;
}

async function loadPluginManifest(
  bucket: R2Bucket,
  pluginId: string,
  version: string,
  digest: string
): Promise<PluginAssetManifest | null> {
  const cacheKey = `${pluginId}:${version}:${digest}`;
  if (manifestCache.has(cacheKey)) {
    return manifestCache.get(cacheKey) ?? null;
  }

  const manifestObject = await bucket.get(`${pluginId}/${version}/${digest}/plugin.json`);
  let parsed: PluginAssetManifest | null = null;
  if (manifestObject) {
    try {
      parsed = (await manifestObject.json()) as PluginAssetManifest;
    } catch {
      parsed = null;
    }
  }

  if (manifestCache.size >= MAX_MANIFEST_CACHE_ENTRIES) {
    const oldestKey = manifestCache.keys().next().value;
    if (oldestKey !== undefined) manifestCache.delete(oldestKey);
  }
  manifestCache.set(cacheKey, parsed);

  return parsed;
}

export async function handlePluginAssetRequest(request: Request, env: PluginAssetEnv): Promise<Response> {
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

  if (!env.PLUGINS_BUCKET || !env.PLUGIN_ASSET_HOST) {
    return new Response('Plugin asset storage is not configured', { status: 503 });
  }

  const url = new URL(request.url);
  const parsed = parsePluginAssetPath(url.pathname);
  if (!parsed) {
    return new Response('Invalid plugin asset path', { status: 400 });
  }

  const requestHost = (request.headers.get('host') ?? url.host).split(':')[0].toLowerCase();
  const baseHost = env.PLUGIN_ASSET_HOST.split(':')[0].toLowerCase();
  if (requestHost !== baseHost) {
    const expectedHost = `${getPluginSubdomainLabel(parsed.pluginId)}.${baseHost}`;
    if (requestHost !== expectedHost) {
      return new Response('Forbidden plugin asset origin', { status: 403 });
    }
  }

  const object =
    request.method === 'HEAD'
      ? await env.PLUGINS_BUCKET.head(parsed.objectKey)
      : await env.PLUGINS_BUCKET.get(parsed.objectKey);
  if (!object) {
    return new Response('Plugin asset not found', { status: 404 });
  }

  const manifest = await loadPluginManifest(env.PLUGINS_BUCKET, parsed.pluginId, parsed.version, parsed.digest);
  const csp = buildEdgePluginCsp(manifest, parsed.pluginId);

  const headers = new Headers();
  if ('writeHttpMetadata' in object) {
    object.writeHttpMetadata(headers);
  }
  headers.set('Content-Type', contentTypeForAssetPath(parsed.assetPath));
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
  headers.set('Content-Security-Policy', csp);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('Access-Control-Allow-Origin', '*');
  if (object.size != null) {
    headers.set('Content-Length', String(object.size));
  }

  if (request.method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }

  return new Response((object as R2ObjectBody).body, { status: 200, headers });
}

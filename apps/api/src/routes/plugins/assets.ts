import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Hono } from '@api/utils/hono';
import { publicApiCors } from '@api/middlewares/cors';
import { getPluginById, getPluginVersion } from '@cio/db/queries/plugin';
import { isVerifiedFirstPartyPluginId } from '@cio/utils/validation/plugin';

const MIME_MAP: Record<string, string> = {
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

interface PluginCspManifest {
  id?: string;
  networkAccess?: { allowedDomains?: string[] };
  runtime?: {
    allowUnsafeEval?: boolean;
  };
}

export function buildPluginCsp(manifest?: PluginCspManifest, pluginId?: string): string {
  const allowedConnectOrigins: string[] = [];

  const rawDomains = manifest?.networkAccess?.allowedDomains ?? [];
  for (const item of rawDomains) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    try {
      const parsed = new URL(trimmed);
      const isSecureOrigin = parsed.protocol === 'https:';
      const isLocalDevelopmentOrigin =
        process.env.NODE_ENV !== 'production' && parsed.protocol === 'http:' && parsed.hostname === 'localhost';
      const hasValidHostname = /^[a-zA-Z0-9.-]+$/.test(parsed.hostname);
      if (
        (isSecureOrigin || isLocalDevelopmentOrigin) &&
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

  const isDev = process.env.NODE_ENV !== 'production';
  const imgSrc = isDev ? "'self' data: https: http: blob:" : "'self' data: https: blob:";
  const effectivePluginId = pluginId ?? manifest?.id;
  const allowsDynamicScriptExecution =
    manifest?.runtime?.allowUnsafeEval === true && isVerifiedFirstPartyPluginId(effectivePluginId);
  const scriptSrc = allowsDynamicScriptExecution
    ? `'self' 'unsafe-eval' ${Array.from(new Set(allowedConnectOrigins)).join(' ')}`.trim()
    : "'self'";

  return `default-src 'self'; connect-src ${connectSrc}; img-src ${imgSrc}; script-src ${scriptSrc}; worker-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.loom.com; object-src 'none'; form-action 'none'; base-uri 'none';`;
}

function resolveArtifactDirectory(pluginId: string, version: string, digest: string): string | null {
  const artifactRoot = process.env.PLUGIN_ARTIFACTS_PATH
    ? path.resolve(process.env.PLUGIN_ARTIFACTS_PATH)
    : path.resolve(process.cwd(), '.plugin-artifacts');

  const releaseDirectory = path.resolve(artifactRoot, pluginId, version, digest);
  if (existsSync(releaseDirectory)) {
    return releaseDirectory;
  }

  return null;
}

export const pluginAssetsRouter = new Hono()
  .use('*', publicApiCors)
  .get('/:pluginId/:version/:digest/:assetPath{.+}', async (c) => {
    const pluginId = c.req.param('pluginId');
    const version = c.req.param('version');
    const digest = c.req.param('digest');
    const assetPath = c.req.param('assetPath');

    if (!pluginId || !/^[a-z0-9]+(\.[a-z0-9_-]+)+$/.test(pluginId)) {
      return c.text('Invalid plugin identifier', 400);
    }

    if (!assetPath || assetPath.includes('..') || assetPath.startsWith('/')) {
      return c.text('Invalid asset path', 400);
    }

    const pluginRecord = await getPluginById(pluginId);
    if (!pluginRecord || pluginRecord.status === 'revoked') {
      return c.text('Plugin artifact not found', 404);
    }

    const versionRecord = await getPluginVersion(pluginId, version);
    if (
      !versionRecord ||
      versionRecord.reviewStatus !== 'approved' ||
      !versionRecord.artifactDigest ||
      versionRecord.artifactDigest !== digest
    ) {
      return c.text('Plugin artifact not found', 404);
    }

    if (process.env.NODE_ENV === 'production') {
      return c.text('Plugin artifacts must be served from PLUGIN_ASSET_ORIGIN in production', 404);
    }

    const artifactDirectory = resolveArtifactDirectory(pluginId, version, digest);
    if (!artifactDirectory) {
      return c.text('Plugin not found', 404);
    }

    const normalizedPluginDir = path.resolve(artifactDirectory);
    const fullPath = path.resolve(normalizedPluginDir, assetPath);

    if (!fullPath.startsWith(`${normalizedPluginDir}${path.sep}`)) {
      return c.text('Forbidden asset path', 403);
    }

    if (!existsSync(fullPath)) {
      return c.text('Asset not found', 404);
    }

    try {
      const fileBytes = await readFile(fullPath);
      const ext = path.extname(fullPath).toLowerCase();
      const contentType = MIME_MAP[ext] ?? 'application/octet-stream';
      let manifest = versionRecord.manifest as PluginCspManifest;
      if (process.env.NODE_ENV !== 'production') {
        const diskManifestPath = path.join(normalizedPluginDir, 'plugin.json');
        if (existsSync(diskManifestPath)) {
          try {
            manifest = JSON.parse(await readFile(diskManifestPath, 'utf8'));
          } catch {
            // Keep versionRecord.manifest on parse error
          }
        }
      }
      const csp = buildPluginCsp(manifest, pluginId);

      const cacheControl =
        process.env.NODE_ENV === 'production'
          ? 'public, max-age=31536000, immutable'
          : 'no-cache, no-store, must-revalidate';

      return new Response(fileBytes, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          'Cross-Origin-Resource-Policy': 'cross-origin',
          'Content-Security-Policy': csp,
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': cacheControl
        }
      });
    } catch (error) {
      return c.text('Failed to read asset', 500);
    }
  });

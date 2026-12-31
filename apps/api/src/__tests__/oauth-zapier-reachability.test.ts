import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Context, Next } from 'hono';
import { describe, expect, it } from 'vitest';

import { ZAPIER_OAUTH_SCOPES, ZAPIER_PUBLIC_API_ROUTES } from '@cio/utils/constants/zapier';

import {
  getPublicApiRouteScope,
  isPublicApiIdentityPath,
  publicApiScopesMiddleware
} from '@api/middlewares/public-api-scopes';
import { v1Router } from '@api/routes/v1';
import { Hono } from '@api/utils/hono';

const ZAPIER_SCOPES = new Set<string>(ZAPIER_OAUTH_SCOPES);
const ZAPIER_SRC_DIR = fileURLToPath(new URL('../../../zapier/src', import.meta.url));
const PLACEHOLDER_ID = '00000000-0000-4000-8000-000000000001';

const ROUTE_BUILDER_FILES = new Set(['lib/api.ts', 'lib/config.ts', 'lib/paths.ts']);
const ZAPIER_ROUTES = Object.entries(ZAPIER_PUBLIC_API_ROUTES);

function readZapierSources(): Array<{ file: string; content: string }> {
  const entries = readdirSync(ZAPIER_SRC_DIR, { recursive: true }) as string[];

  return entries
    .filter((entry) => entry.endsWith('.ts'))
    .sort()
    .map((file) => ({ file, content: readFileSync(join(ZAPIER_SRC_DIR, file), 'utf8') }));
}

function toConcretePath(routePath: string): string {
  return `/public-api/v1${routePath.replace(/:[A-Za-z]+/g, PLACEHOLDER_ID)}`;
}

function buildZapierScopedV1App() {
  const registeredRoutes = new Set<string>();
  const scopedRouter = new Hono()
    .use('*', async (c: Context, next: Next) => {
      c.set('automationKey', {
        id: 'zapier-oauth-key',
        organizationId: 'org-1',
        createdByProfileId: 'admin-1',
        type: 'api',
        scopes: [...ZAPIER_OAUTH_SCOPES]
      } as never);
      await next();
    })
    .use('*', publicApiScopesMiddleware);

  for (const route of v1Router.routes) {
    if (route.method === 'ALL') continue;

    const routeKey = `${route.method} ${route.path}`;
    if (registeredRoutes.has(routeKey)) continue;

    registeredRoutes.add(routeKey);
    scopedRouter.on(route.method, route.path, (c) => c.json({ ok: true }));
  }

  return new Hono().route('/public-api/v1', scopedRouter);
}

describe('Zapier OAuth scope reachability', () => {
  it('opens exactly the public API routes the Zapier app is meant to reach', () => {
    const reachable = v1Router.routes
      .filter((route) => route.method !== 'ALL')
      .filter((route) => {
        const path = toConcretePath(route.path);
        const scope = getPublicApiRouteScope(route.method, path);

        return isPublicApiIdentityPath(path) || (scope !== null && ZAPIER_SCOPES.has(scope));
      })
      .map((route) => `${route.method} ${route.path}`)
      .sort();

    expect(reachable).toMatchSnapshot();
  });

  it('lets ZAPIER_OAUTH_SCOPES reach every route in ZAPIER_PUBLIC_API_ROUTES', async () => {
    const app = buildZapierScopedV1App();

    for (const [key, route] of ZAPIER_ROUTES) {
      const response = await app.request(toConcretePath(route.path), { method: route.method });

      expect(response.status, `${key}: ${route.method} ${route.path}`).toBe(200);
    }
  });

  it('names only real public API routes in ZAPIER_PUBLIC_API_ROUTES', () => {
    const registered = new Set(
      v1Router.routes.map((route) => `${route.method} ${route.path.replace(/:[A-Za-z]+/g, ':param')}`)
    );
    const missing = ZAPIER_ROUTES.filter(
      ([, route]) => !registered.has(`${route.method} ${route.path.replace(/:[A-Za-z]+/g, ':param')}`)
    ).map(([key]) => key);

    expect(missing).toEqual([]);
  });

  it('builds every public API URL in the Zapier app through apiRoute', () => {
    const bypasses = readZapierSources()
      .filter(({ file }) => !ROUTE_BUILDER_FILES.has(file))
      .filter(({ content }) => /\bapiUrl\b|\bpublicApiResource\(\)\s*\+|['"`]\/public-api\/v1/.test(content))
      .map(({ file }) => file);

    expect(bypasses).toEqual([]);
  });

  it('uses every route in ZAPIER_PUBLIC_API_ROUTES somewhere in the Zapier app', () => {
    const source = readZapierSources()
      .map(({ content }) => content)
      .join('\n');
    const unused = ZAPIER_ROUTES.map(([key]) => key).filter(
      (key) => !source.includes(`apiRoute('${key}'`) && !source.includes(`ZAPIER_PUBLIC_API_ROUTES.${key}`)
    );

    expect(unused).toEqual([]);
  });
});

import { readdirSync, readFileSync, statSync, writeFileSync } from 'fs';
import { join, relative } from 'path';
import { describe, expect, it } from 'vitest';

const ROUTES_DIR = join(__dirname, '..', 'routes');
const MANIFEST_PATH = join(__dirname, 'route-guards.manifest.json');
const METHOD_PATTERN = /\.(get|post|put|patch|delete|all)\(\s*(['"`][^'"`]*['"`])\s*,/g;
const HANDLER_START = /async\s*\(|\(c\)\s*=>|\(c,\s*next\)|async function/;
const MIDDLEWARE_NAME = /\b(\w*Middleware\w*)\b/g;
const ROUTER_USE = /\.use\(\s*(?:['"`]\*['"`]\s*,\s*)?(\w*Middleware\w*)/g;

const SERVER_KEY_ONLY = 'apiKeyMiddleware';
const SESSION_ACCEPTING_API_KEY_ROUTES = new Set(['license.ts GET /features']);
const SERVER_KEY_ONLY_ROUTES = [
  /^internal\/(account|compliance|moderation|tracking)\.ts /,
  /^mail\//,
  /^agent\/credits-purchase\.ts /,
  /^organization\/organization\.ts (GET \/|GET \/first|(POST|PUT) \/plan(?!\/claim))(\/|$)/
];
const VALUE_WRITER_ROUTE = /^(agent|organization)\/.* (POST|PUT|PATCH|DELETE) \/(credits|plan)\b/;
const ADMIN_VALUE_WRITER_ROUTES = new Set(['organization/organization.ts POST /plan/claim']);

function listRouteFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const fullPath = join(directory, entry);
    if (statSync(fullPath).isDirectory()) return listRouteFiles(fullPath);

    return fullPath.endsWith('.ts') && !fullPath.includes('.test.') ? [fullPath] : [];
  });
}

function scanRouteFile(filePath: string): Record<string, string> {
  const source = readFileSync(filePath, 'utf8');
  const relativePath = relative(ROUTES_DIR, filePath);
  const routerWide = [...source.matchAll(ROUTER_USE)].map((match) => `use:${match[1]}`);
  const entries: Record<string, string> = {};

  for (const match of source.matchAll(METHOD_PATTERN)) {
    const afterPath = source.slice(match.index! + match[0].length, match.index! + match[0].length + 900);
    const handler = afterPath.search(HANDLER_START);
    const chain = handler === -1 ? afterPath.slice(0, 300) : afterPath.slice(0, handler);
    const guards = [...chain.matchAll(MIDDLEWARE_NAME)].map((guard) => guard[1]);
    const key = `${relativePath} ${match[1].toUpperCase()} ${match[2].slice(1, -1)}`;
    const merged = [...routerWide, ...guards];

    entries[key] = merged.length > 0 ? merged.join(',') : '(none)';
  }

  return entries;
}

function scanAllRoutes(): Record<string, string> {
  const scanned = listRouteFiles(ROUTES_DIR)
    .sort()
    .reduce<Record<string, string>>((all, filePath) => ({ ...all, ...scanRouteFile(filePath) }), {});

  return Object.fromEntries(Object.entries(scanned).sort(([a], [b]) => a.localeCompare(b)));
}

const currentGuards = scanAllRoutes();

if (process.env.UPDATE_ROUTE_GUARDS === '1') {
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(currentGuards, null, 2)}\n`);
}

describe('route guard manifest', () => {
  it('matches the committed manifest', () => {
    const committed = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as Record<string, string>;
    const added = Object.keys(currentGuards).filter((key) => !(key in committed));
    const removed = Object.keys(committed).filter((key) => !(key in currentGuards));
    const changed = Object.keys(currentGuards).filter(
      (key) => key in committed && committed[key] !== currentGuards[key]
    );

    const report = [
      ...added.map((key) => `added   ${key} -> ${currentGuards[key]}`),
      ...removed.map((key) => `removed ${key}`),
      ...changed.map((key) => `changed ${key}: ${committed[key]} -> ${currentGuards[key]}`)
    ];

    expect(
      report,
      'A route or its guard changed. Confirm who is meant to call it (see "Value-bearing endpoints" in AGENTS.md), then run `pnpm --filter @cio/api route-guards:update` and commit the manifest.'
    ).toEqual([]);
  });

  it('keeps server-to-server routes on the server key only', () => {
    const offenders = Object.entries(currentGuards)
      .filter(([key]) => SERVER_KEY_ONLY_ROUTES.some((pattern) => pattern.test(key)))
      .filter(([, guards]) => guards !== SERVER_KEY_ONLY)
      .map(([key]) => key);

    expect(offenders).toEqual([]);
  });

  it('never accepts a user session on a route guarded by authOrApiKeyMiddleware', () => {
    const offenders = Object.entries(currentGuards)
      .filter(([, guards]) => guards.includes('authOrApiKeyMiddleware'))
      .map(([key]) => key)
      .filter((key) => !SESSION_ACCEPTING_API_KEY_ROUTES.has(key));

    expect(offenders).toEqual([]);
  });

  it('does not expose a credit or plan writer to a session', () => {
    const offenders = Object.entries(currentGuards)
      .filter(([key]) => VALUE_WRITER_ROUTE.test(key))
      .filter(([key, guards]) => guards !== SERVER_KEY_ONLY && !ADMIN_VALUE_WRITER_ROUTES.has(key))
      .map(([key]) => key);

    expect(offenders).toEqual([]);
  });
});

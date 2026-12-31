import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'fs';
import { dirname, join, relative, sep } from 'path';
import { describe, expect, it } from 'vitest';

const ROUTES_DIR = join(__dirname, '..', 'routes');
const MANIFEST_PATH = join(__dirname, 'route-guards.manifest.json');
const METHOD_PATTERN = /\.(get|post|put|patch|delete|all|options|head)\(\s*(['"`][^'"`]*['"`])\s*,/g;
const ON_PATTERN = /\.on\(\s*(\[[^\]]*\]|['"`][^'"`]*['"`])\s*,\s*(['"`][^'"`]*['"`])\s*,/g;
const ROUTE_MOUNT = /\.route\(\s*(['"`][^'"`]*['"`])\s*,\s*(\w+)/g;
const HANDLER_START = /async\s*\(|\(c\)\s*=>|\(c,\s*next\)|async function/;
const GUARD_NAME = '\\w*(?:Middleware|RateLimit|Limiter)\\w*|requireLicense(?:\\([^)]*\\))?';
const MIDDLEWARE_NAME = new RegExp(`\\b(${GUARD_NAME})`, 'g');
const ROUTER_USE = new RegExp(`\\.use\\(\\s*(?:['"\`]\\*['"\`]\\s*,\\s*)?(${GUARD_NAME})`, 'g');

const SERVER_KEY_ONLY = 'apiKeyMiddleware';
const MOUNT_MARKER = '(mount)';

function isServerKeyOnly(guards: string) {
  const accessGuards = guards.split(',').filter((guard) => !/RateLimit|Limiter/.test(guard));

  return accessGuards.length === 1 && accessGuards[0] === SERVER_KEY_ONLY;
}

function routeEntries() {
  return Object.entries(currentGuards).filter(([, guards]) => guards !== MOUNT_MARKER);
}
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

function readSource(filePath: string): string {
  return readFileSync(filePath, 'utf8').replaceAll('\r\n', '\n');
}

function readRouterWideGuards(filePath: string): string[] {
  const source = readSource(filePath);

  return [...source.matchAll(ROUTER_USE)].map((match) => `use:${match[1]}`);
}

function readInheritedGuards(filePath: string): string[] {
  const inherited: string[] = [];
  let directory = dirname(filePath);

  while (directory.startsWith(ROUTES_DIR)) {
    const indexPath = join(directory, 'index.ts');

    if (indexPath !== filePath && existsSync(indexPath)) {
      inherited.unshift(...readRouterWideGuards(indexPath).map((guard) => `inherited:${guard}`));
    }

    if (directory === ROUTES_DIR) break;
    directory = dirname(directory);
  }

  return inherited;
}

function scanRouteFile(filePath: string): Record<string, string> {
  const source = readSource(filePath);
  const relativePath = relative(ROUTES_DIR, filePath).split(sep).join('/');
  const routerWide = [...readInheritedGuards(filePath), ...readRouterWideGuards(filePath)];
  const entries: Record<string, string> = {};
  const registrations = [
    ...[...source.matchAll(METHOD_PATTERN)].map((match) => ({
      match,
      method: match[1].toUpperCase(),
      path: match[2]
    })),
    ...[...source.matchAll(ON_PATTERN)].flatMap((match) =>
      match[1]
        .replace(/['"`\s[\]]/g, '')
        .split(',')
        .map((method) => ({ match, method: method.toUpperCase(), path: match[2] }))
    )
  ];

  for (const { match, method, path } of registrations) {
    const afterPath = source.slice(match.index! + match[0].length, match.index! + match[0].length + 900);
    const handler = afterPath.search(HANDLER_START);
    const chain = handler === -1 ? afterPath.slice(0, 300) : afterPath.slice(0, handler);
    const guards = [...chain.matchAll(MIDDLEWARE_NAME)].map((guard) => guard[1]);
    const key = `${relativePath} ${method} ${path.slice(1, -1)}`;
    const merged = [...routerWide, ...guards];

    entries[key] = merged.length > 0 ? merged.join(',') : '(none)';
  }

  for (const mount of source.matchAll(ROUTE_MOUNT)) {
    entries[`${relativePath} MOUNT ${mount[1].slice(1, -1)} ${mount[2]}`] = '(mount)';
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
    const offenders = routeEntries()
      .filter(([key]) => SERVER_KEY_ONLY_ROUTES.some((pattern) => pattern.test(key)))
      .filter(([, guards]) => !isServerKeyOnly(guards))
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
    const offenders = routeEntries()
      .filter(([key]) => VALUE_WRITER_ROUTE.test(key))
      .filter(([key, guards]) => !isServerKeyOnly(guards) && !ADMIN_VALUE_WRITER_ROUTES.has(key))
      .map(([key]) => key);

    expect(offenders).toEqual([]);
  });
});

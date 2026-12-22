import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { KB_SITE_RESERVED_PATHS } from '@cio/utils/validation/kb';
import { match } from './kbSitePath';

const ROUTES_DIR = fileURLToPath(new URL('../routes', import.meta.url));
const STATIC_DIR = fileURLToPath(new URL('../../static', import.meta.url));

function topLevelSegments(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory()) return [];
    if (entry.name.startsWith('(')) return topLevelSegments(`${dir}/${entry.name}`);
    if (entry.name.startsWith('[')) return [];

    return [entry.name];
  });
}

describe('kbSitePath matcher', () => {
  it('reserves every top-level route and static folder', () => {
    const reserved = new Set<string>(KB_SITE_RESERVED_PATHS);
    const served = [...topLevelSegments(ROUTES_DIR), ...topLevelSegments(STATIC_DIR)];

    expect(served.filter((segment) => !reserved.has(segment))).toEqual([]);
  });

  it('matches a chosen help site address only', () => {
    expect(match('help')).toBe(true);
    expect(match('courses')).toBe(false);
    expect(match('Help')).toBe(false);
  });
});

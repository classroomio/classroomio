import { describe, expect, it } from 'vitest';

import dashboardEnglish from '../../../apps/dashboard/src/lib/utils/translations/en.json';
import { isReservedSiteSlug } from '../src/constants/site';
import { SITE_PAID_PAGE_LIMIT } from '../src/plans';
import {
  SITE_STARTER_KIT_IDS,
  buildSiteStarterKit,
  getSiteStarterKitCopyKeys,
  isSiteStarterKitId
} from '../src/site-builder';
import { ZSitePageDocument, ZSiteTheme } from '../src/validation/site';

function resolveEnglish(key: string): string | undefined {
  const value = key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dashboardEnglish);

  return typeof value === 'string' ? value : undefined;
}

function copyFor(kitId: (typeof SITE_STARTER_KIT_IDS)[number]) {
  return Object.fromEntries(getSiteStarterKitCopyKeys(kitId).map((key) => [key, resolveEnglish(key) ?? '']));
}

describe.each(SITE_STARTER_KIT_IDS)('starter kit %s', (kitId) => {
  const copy = copyFor(kitId);
  const kit = buildSiteStarterKit(kitId, copy);

  it('reads only translation keys that exist in the English dashboard translations', () => {
    const missing = Object.entries(copy)
      .filter(([, text]) => text === '')
      .map(([key]) => key);

    expect(missing).toEqual([]);
  });

  it('builds valid documents and a valid theme', () => {
    expect(ZSiteTheme.safeParse(kit.theme).success).toBe(true);
    expect(ZSitePageDocument.safeParse(kit.home).success).toBe(true);

    for (const page of kit.pages) expect(ZSitePageDocument.safeParse(page.document).success).toBe(true);
  });

  it('uses free slugs, unique within the kit, and leaves room for the system pages', () => {
    const slugs = kit.pages.map((page) => page.slug);

    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs.filter(isReservedSiteSlug)).toEqual([]);
    expect(slugs.length + 4).toBeLessThanOrEqual(SITE_PAID_PAGE_LIMIT);
  });

  it('writes the resolved text, never a translation key', () => {
    const serialized = JSON.stringify([kit.home, kit.pages]);

    expect(serialized).not.toContain('site.kits.');
    expect(serialized).toContain(copy[getSiteStarterKitCopyKeys(kitId)[0]]);
  });

  it('is deterministic', () => {
    expect(buildSiteStarterKit(kitId, copy)).toEqual(kit);
  });

  it('rejects copy that lacks a key', () => {
    const [firstKey] = getSiteStarterKitCopyKeys(kitId);
    const { [firstKey]: omitted, ...rest } = copy;

    expect(omitted).toBeDefined();
    expect(() => buildSiteStarterKit(kitId, rest)).toThrow(firstKey);
  });
});

describe('starter kit ids', () => {
  it('recognises kit ids only', () => {
    expect(isSiteStarterKitId('career-academy')).toBe(true);
    expect(isSiteStarterKitId('missing')).toBe(false);
  });
});

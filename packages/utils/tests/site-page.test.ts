import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { SITE_RESERVED_SLUGS, isReservedSiteSlug } from '../src/constants/site';
import {
  ZCreateSitePage,
  ZReplaceSiteRedirects,
  ZSaveSitePageDraft,
  ZSitePageSlug,
  ZUpdateSitePageSettings
} from '../src/validation/site';
import { buildSiteDocument } from './site-fixtures';

const dashboardRoutesDir = fileURLToPath(new URL('../../../apps/dashboard/src/routes', import.meta.url));
const dashboardStaticDir = fileURLToPath(new URL('../../../apps/dashboard/static', import.meta.url));

function listTopLevelRouteSegments(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      if (entry.name.startsWith('(')) return listTopLevelRouteSegments(`${directory}/${entry.name}`);
      if (entry.name.startsWith('[')) return [];

      return [entry.name];
    });
}

describe('SITE_RESERVED_SLUGS', () => {
  it('covers every top-level route directory in the dashboard', () => {
    const missing = listTopLevelRouteSegments(dashboardRoutesDir).filter((segment) => !isReservedSiteSlug(segment));

    expect(missing).toEqual([]);
  });

  it('covers every top-level static file and folder in the dashboard', () => {
    const missing = readdirSync(dashboardStaticDir).filter((name) => !isReservedSiteSlug(name));

    expect(missing).toEqual([]);
  });

  it('only checks the first segment', () => {
    expect(isReservedSiteSlug('login/help')).toBe(true);
    expect(isReservedSiteSlug('/Login')).toBe(true);
    expect(isReservedSiteSlug('bootcamps/login')).toBe(false);
    expect(isReservedSiteSlug('_anything')).toBe(true);
  });

  it('has no duplicates', () => {
    expect(new Set(SITE_RESERVED_SLUGS).size).toBe(SITE_RESERVED_SLUGS.length);
  });
});

describe('ZSitePageSlug', () => {
  it.each(['about', 'bootcamps/business-analysis-bootcamp', 'a-1/b-2/c-3'])('accepts %s', (slug) => {
    expect(ZSitePageSlug.safeParse(slug).success).toBe(true);
  });

  it.each(['', '/about', 'about/', 'About', 'a b', 'a//b', 'login', 'courses/all', 'blog', 'a/b/c/d/e/f'])(
    'rejects %j',
    (slug) => {
      expect(ZSitePageSlug.safeParse(slug).success).toBe(false);
    }
  );
});

describe('site page request schemas', () => {
  it('requires expectedVersion when saving a draft', () => {
    expect(ZSaveSitePageDraft.safeParse({ document: buildSiteDocument() }).success).toBe(false);
    expect(ZSaveSitePageDraft.safeParse({ document: buildSiteDocument(), expectedVersion: 3 }).success).toBe(true);
  });

  it('creates a blank page by default and rejects a reserved slug', () => {
    expect(ZCreateSitePage.parse({ title: 'About', slug: 'about' }).source).toEqual({ kind: 'blank' });
    expect(ZCreateSitePage.safeParse({ title: 'Login', slug: 'login' }).success).toBe(false);
  });

  it('does not fill in settings an update leaves out', () => {
    const parsed = ZUpdateSitePageSettings.parse({ title: 'New title' });

    expect(parsed).toEqual({ title: 'New title', createRedirect: false });
  });

  it('validates redirects', () => {
    const redirect = { fromPath: '/old', toPath: '/new', permanent: true };

    expect(ZReplaceSiteRedirects.safeParse({ redirects: [redirect] }).success).toBe(true);
    expect(ZReplaceSiteRedirects.safeParse({ redirects: [redirect, redirect] }).success).toBe(false);
    expect(ZReplaceSiteRedirects.safeParse({ redirects: [{ ...redirect, fromPath: '/login' }] }).success).toBe(false);
    expect(
      ZReplaceSiteRedirects.safeParse({ redirects: [{ ...redirect, toPath: 'javascript:alert(1)' }] }).success
    ).toBe(false);
    expect(ZReplaceSiteRedirects.safeParse({ redirects: [{ ...redirect, toPath: '//evil.example' }] }).success).toBe(
      false
    );
  });
});

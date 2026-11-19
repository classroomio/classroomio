import { describe, expect, it } from 'vitest';
import type { SitePageSummary } from '../../../utils/types';
import { getPageStatus, isSystemPage } from './page-status';
import {
  buildPageSettingsBody,
  isPageSettingsDirty,
  isSlugChanged,
  toPageSettingsDraft,
  validatePageSettingsDraft
} from './page-settings';

const summary = {
  id: 'page-1',
  kind: 'CUSTOM',
  slug: 'about',
  title: 'About',
  seo: { title: 'About us', description: 'Who we are', noindex: true },
  showInNav: true,
  access: 'public',
  status: 'PUBLISHED',
  hasUnpublishedChanges: false
} as unknown as SitePageSummary;

describe('toPageSettingsDraft', () => {
  it('copies the summary and its SEO fields', () => {
    expect(toPageSettingsDraft(summary)).toEqual({
      title: 'About',
      slug: 'about',
      showInNav: true,
      access: 'public',
      seoTitle: 'About us',
      seoDescription: 'Who we are',
      ogImage: undefined,
      noindex: true,
      canonicalUrl: '',
      createRedirect: false
    });
  });
});

describe('isPageSettingsDirty', () => {
  it('is false for an untouched draft and true after an edit', () => {
    const baseline = toPageSettingsDraft(summary);

    expect(isPageSettingsDirty({ ...baseline }, baseline)).toBe(false);
    expect(isPageSettingsDirty({ ...baseline, title: 'About us' }, baseline)).toBe(true);
  });
});

describe('validatePageSettingsDraft', () => {
  const baseline = toPageSettingsDraft(summary);

  it('accepts the saved settings', () => {
    expect(validatePageSettingsDraft(baseline, { isSystemPage: false, takenSlugs: ['contact'] })).toEqual({});
  });

  it('flags a blank title, a taken slug and a non-https canonical URL', () => {
    const errors = validatePageSettingsDraft(
      { ...baseline, title: ' ', slug: 'Contact', canonicalUrl: 'http://example.com' },
      { isSystemPage: false, takenSlugs: ['contact'] }
    );

    expect(errors.title).toBe('site.page_settings.errors.title_required');
    expect(errors.slug).toBe('site.page_settings.errors.slug_duplicate');
    expect(errors.canonicalUrl).toBe('site.page_settings.errors.canonical_https');
  });

  it('skips the slug check for system pages', () => {
    const errors = validatePageSettingsDraft({ ...baseline, slug: '' }, { isSystemPage: true, takenSlugs: [] });

    expect(errors.slug).toBeUndefined();
  });

  it('enforces the hard SEO limits', () => {
    const errors = validatePageSettingsDraft(
      { ...baseline, seoTitle: 'a'.repeat(71), seoDescription: 'a'.repeat(321) },
      { isSystemPage: false, takenSlugs: [] }
    );

    expect(errors.seoTitle).toBeDefined();
    expect(errors.seoDescription).toBeDefined();
  });
});

describe('buildPageSettingsBody', () => {
  const baseline = toPageSettingsDraft(summary);

  it('omits empty SEO fields and an unchanged slug', () => {
    const body = buildPageSettingsBody({ ...baseline, seoTitle: ' ', noindex: false }, baseline, false);

    expect(body).toEqual({
      title: 'About',
      showInNav: true,
      access: 'public',
      seo: { description: 'Who we are' }
    });
  });

  it('sends the normalized slug and redirect flag when the slug changed', () => {
    const draft = { ...baseline, slug: '/About-Us', createRedirect: true };

    expect(isSlugChanged(draft, baseline)).toBe(true);
    expect(buildPageSettingsBody(draft, baseline, false)).toMatchObject({ slug: 'about-us', createRedirect: true });
  });

  it('never sends a slug for system pages', () => {
    const body = buildPageSettingsBody({ ...baseline, slug: 'other' }, baseline, true);

    expect(body.slug).toBeUndefined();
    expect(body.createRedirect).toBeUndefined();
  });
});

describe('getPageStatus', () => {
  it('maps status and unpublished changes onto a badge kind', () => {
    expect(getPageStatus({ status: 'DRAFT', hasUnpublishedChanges: true })).toBe('draft');
    expect(getPageStatus({ status: 'PUBLISHED', hasUnpublishedChanges: false })).toBe('published');
    expect(getPageStatus({ status: 'PUBLISHED', hasUnpublishedChanges: true })).toBe('changed');
  });

  it('treats every kind but custom as a system page', () => {
    expect(isSystemPage({ kind: 'HOME' })).toBe(true);
    expect(isSystemPage({ kind: 'CUSTOM' })).toBe(false);
  });
});

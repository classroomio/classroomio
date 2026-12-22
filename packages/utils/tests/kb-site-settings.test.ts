import { describe, expect, it } from 'vitest';
import { DEFAULT_KB_SITE_SETTINGS, normalizeKbSiteSettings } from '../src/validation/kb/site';

describe('normalizeKbSiteSettings', () => {
  it('returns the defaults for an empty record', () => {
    expect(normalizeKbSiteSettings(undefined)).toEqual(DEFAULT_KB_SITE_SETTINGS);
  });

  it('keeps valid fields and replaces invalid ones', () => {
    expect(
      normalizeKbSiteSettings({ layout: 'docs', theme: 'not-a-theme', accent: '#12ab9F', breadcrumbs: 'sideways' })
    ).toEqual({
      layout: 'docs',
      theme: null,
      accent: '#12ab9F',
      breadcrumbs: 'auto',
      home: DEFAULT_KB_SITE_SETTINGS.home
    });
  });

  it('keeps an explicit theme', () => {
    expect(normalizeKbSiteSettings({ theme: 'editorial' }).theme).toBe('editorial');
  });

  it('keeps valid home fields and drops unsafe ones', () => {
    const home = normalizeKbSiteSettings({
      home: {
        hero: 'image',
        heroImage: '1506905925346-21bda4d32df4',
        colorfulTopics: false,
        popularSearches: ['Refunds', 'Certificates'],
        supportUrl: 'javascript:alert(1)'
      }
    }).home;

    expect(home).toEqual({
      hero: 'image',
      heroImage: '1506905925346-21bda4d32df4',
      colorfulTopics: false,
      greeting: true,
      popularSearches: ['Refunds', 'Certificates'],
      supportUrl: null
    });
  });

  it('rejects a hero image that is a url', () => {
    expect(normalizeKbSiteSettings({ home: { heroImage: 'https://evil.test/x.png' } }).home.heroImage).toBeNull();
  });
});

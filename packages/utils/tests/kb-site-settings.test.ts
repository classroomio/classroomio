import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KB_SITE_SETTINGS,
  KB_SITE_RESERVED_PATHS,
  KB_SITE_SILK_PRESETS,
  isKbSitePathAvailable,
  normalizeKbSiteSettings,
  ZKbSiteSettings
} from '../src/validation/kb/site';
import { ZPublicApiUpdateKbSiteSettings } from '../src/validation/public-api/kb';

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
      home: DEFAULT_KB_SITE_SETTINGS.home,
      address: DEFAULT_KB_SITE_SETTINGS.address,
      features: DEFAULT_KB_SITE_SETTINGS.features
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
      silkPreset: 'accent',
      heroImage: '1506905925346-21bda4d32df4',
      colorfulTopics: false,
      greeting: true,
      popularSearches: ['Refunds', 'Certificates'],
      supportUrl: null
    });
  });

  it('defaults the hero to silk', () => {
    expect(normalizeKbSiteSettings(undefined).home.hero).toBe('silk');
  });

  it('keeps each hero style', () => {
    for (const hero of ['silk', 'aurora', 'dots', 'image']) {
      expect(normalizeKbSiteSettings({ home: { hero } }).home.hero).toBe(hero);
    }
  });

  it('moves the retired gradient and plain heroes to silk', () => {
    expect(normalizeKbSiteSettings({ home: { hero: 'gradient' } }).home.hero).toBe('silk');
    expect(normalizeKbSiteSettings({ home: { hero: 'plain' } }).home.hero).toBe('silk');
  });

  it('lets the public API set a hero style but not a retired one', () => {
    expect(ZPublicApiUpdateKbSiteSettings.safeParse({ home: { hero: 'aurora' } }).success).toBe(true);
    expect(ZPublicApiUpdateKbSiteSettings.safeParse({ home: { hero: 'gradient' } }).success).toBe(false);
  });

  it('defaults the silk preset to the accent so existing sites keep their look', () => {
    expect(normalizeKbSiteSettings(undefined).home.silkPreset).toBe('accent');
    expect(normalizeKbSiteSettings({ home: { hero: 'silk' } }).home.silkPreset).toBe('accent');
  });

  it('keeps each silk preset and drops an unknown one', () => {
    for (const silkPreset of KB_SITE_SILK_PRESETS) {
      expect(normalizeKbSiteSettings({ home: { silkPreset } }).home.silkPreset).toBe(silkPreset);
    }
    expect(normalizeKbSiteSettings({ home: { silkPreset: 'neon' } }).home.silkPreset).toBe('accent');
  });

  it('lets the public API set a silk preset but not an unknown one', () => {
    expect(ZPublicApiUpdateKbSiteSettings.safeParse({ home: { silkPreset: 'sunset' } }).success).toBe(true);
    expect(ZPublicApiUpdateKbSiteSettings.safeParse({ home: { silkPreset: 'neon' } }).success).toBe(false);
  });

  it('rejects a hero image that is a url', () => {
    expect(normalizeKbSiteSettings({ home: { heroImage: 'https://evil.test/x.png' } }).home.heroImage).toBeNull();
  });

  it('keeps a valid address and lowercases the path', () => {
    expect(normalizeKbSiteSettings({ address: { path: 'Docs', name: '  Halden Help  ' } }).address).toEqual({
      path: 'docs',
      name: 'Halden Help'
    });
  });

  it('falls back to the default path for a reserved or malformed path', () => {
    expect(normalizeKbSiteSettings({ address: { path: 'courses' } }).address.path).toBe('help');
    expect(normalizeKbSiteSettings({ address: { path: '../admin' } }).address.path).toBe('help');
  });

  it('stores an empty name as null', () => {
    expect(normalizeKbSiteSettings({ address: { path: 'help', name: '   ' } }).address.name).toBeNull();
  });

  it('keeps boolean features and defaults the rest', () => {
    expect(normalizeKbSiteSettings({ features: { askAi: true, showUpdated: 'yes' } }).features).toEqual({
      askAi: true,
      relatedCourses: true,
      showUpdated: true,
      searchIndexing: true
    });
  });

  it('keeps search indexing off once an academy turns it off', () => {
    expect(normalizeKbSiteSettings({ features: { searchIndexing: false } }).features.searchIndexing).toBe(false);
    expect(normalizeKbSiteSettings({}).features.searchIndexing).toBe(true);
  });
});

describe('isKbSitePathAvailable', () => {
  it('accepts short lowercase slugs', () => {
    expect(isKbSitePathAvailable('help')).toBe(true);
    expect(isKbSitePathAvailable('support-docs')).toBe(true);
  });

  it('rejects reserved routes, api prefixes and bad shapes', () => {
    for (const path of KB_SITE_RESERVED_PATHS) {
      expect(isKbSitePathAvailable(path)).toBe(false);
    }
    expect(isKbSitePathAvailable('apidocs')).toBe(false);
    expect(isKbSitePathAvailable('-help')).toBe(false);
    expect(isKbSitePathAvailable('help/me')).toBe(false);
    expect(isKbSitePathAvailable('Help')).toBe(false);
    expect(isKbSitePathAvailable('a'.repeat(41))).toBe(false);
  });

  it('rejects a reserved path when saving', () => {
    const result = ZKbSiteSettings.safeParse({
      ...DEFAULT_KB_SITE_SETTINGS,
      address: { path: 'login', name: null }
    });

    expect(result.success).toBe(false);
  });
});

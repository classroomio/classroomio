import { describe, expect, it } from 'vitest';

import { ZSiteChrome, ZSiteTheme } from '../src/validation/site';

describe('ZSiteTheme', () => {
  it('accepts a preset with allowlisted overrides', () => {
    const result = ZSiteTheme.safeParse({
      preset: 'quartz',
      overrides: {
        '--landing-accent': '#1d4ed8',
        '--landing-font-heading': 'Space Grotesk',
        '--landing-radius-card': 'lg',
        '--landing-section-space': 'spacious'
      }
    });

    expect(result.success).toBe(true);
  });

  it('defaults overrides to empty', () => {
    expect(ZSiteTheme.parse({ preset: 'bold' }).overrides).toEqual({});
  });

  it.each([
    { label: 'unknown token', overrides: { '--landing-evil': '#fff' } },
    { label: 'css injection in a colour', overrides: { '--landing-accent': 'red; background: url(x)' } },
    { label: 'font outside the curated list', overrides: { '--landing-font-body': 'Comic Sans MS' } },
    { label: 'radius outside the scale', overrides: { '--landing-radius-card': '13px' } }
  ])('rejects $label', ({ overrides }) => {
    expect(ZSiteTheme.safeParse({ preset: 'custom', overrides }).success).toBe(false);
  });

  it('allows a base only on a custom theme', () => {
    expect(ZSiteTheme.safeParse({ preset: 'custom', base: 'saas' }).success).toBe(true);
    expect(ZSiteTheme.safeParse({ preset: 'saas', base: 'bold' }).success).toBe(false);
  });
});

describe('ZSiteChrome', () => {
  it('parses an empty object to a valid empty chrome', () => {
    const chrome = ZSiteChrome.parse({});

    expect(chrome.header.items).toEqual([]);
    expect(chrome.header.sticky).toBe(true);
    expect(chrome.footer.columns).toEqual([]);
    expect(chrome.profile.sameAs).toEqual([]);
  });

  it('accepts a mega menu and a dropdown', () => {
    const result = ZSiteChrome.safeParse({
      header: {
        items: [
          {
            id: 'n1',
            kind: 'mega',
            label: 'Programmes',
            columns: [
              {
                id: 'c1',
                heading: 'Bootcamps',
                items: [{ id: 'i1', label: 'Data', link: { kind: 'course', value: 'data' } }]
              }
            ]
          },
          {
            id: 'n2',
            kind: 'dropdown',
            label: 'Business',
            children: [{ id: 'i2', label: 'Hire', link: { kind: 'page', value: 'hire' } }]
          }
        ]
      }
    });

    expect(result.success).toBe(true);
  });

  it('rejects an unsafe social link and an enabled floating button without a link', () => {
    expect(
      ZSiteChrome.safeParse({ footer: { brand: { socials: [{ platform: 'x', href: 'javascript:alert(1)' }] } } })
        .success
    ).toBe(false);
    expect(ZSiteChrome.safeParse({ floatingContact: { enabled: true } }).success).toBe(false);
  });
});

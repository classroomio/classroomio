import { describe, expect, it } from 'vitest';
import type { TSiteTheme } from '@cio/utils/validation/site';
import { siteThemeFontsHref } from '@cio/ui/custom/site-builder/theme/site-theme';

const customTheme = (overrides: NonNullable<TSiteTheme['overrides']>): TSiteTheme => ({
  preset: 'custom',
  base: 'minimal',
  overrides
});

describe('siteThemeFontsHref', () => {
  it('loads the heading, body and mono families the theme resolves to', () => {
    const href = siteThemeFontsHref(
      customTheme({
        '--landing-font-heading': 'Space Grotesk',
        '--landing-font-body': 'Inter',
        '--landing-mono-family': 'JetBrains Mono'
      })
    );

    expect(href).toContain('family=Space+Grotesk:wght@400;500;600;700');
    expect(href).toContain('family=Inter:wght@400;500;600;700');
    expect(href).toContain('family=JetBrains+Mono:wght@400;500;600;700');
    expect(href?.endsWith('&display=swap')).toBe(true);
  });

  it('requests italics for serif families only', () => {
    const href = siteThemeFontsHref(
      customTheme({ '--landing-font-heading': 'Fraunces', '--landing-font-body': 'Inter' })
    );

    expect(href).toContain('family=Fraunces:ital,wght@0,400');
    expect(href).not.toContain('Inter:ital');
  });

  it('uses the axes a family actually offers', () => {
    const href = siteThemeFontsHref(
      customTheme({ '--landing-font-heading': 'DM Serif Display', '--landing-mono-family': 'Space Mono' })
    );

    expect(href).toContain('family=DM+Serif+Display&');
    expect(href).toContain('family=Space+Mono:wght@400;700');
  });

  it('loads each family once', () => {
    const href = siteThemeFontsHref(customTheme({ '--landing-font-heading': 'Inter', '--landing-font-body': 'Inter' }));

    expect(href?.match(/family=Inter/g)).toHaveLength(1);
  });
});

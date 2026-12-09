import { describe, expect, it } from 'vitest';
import type { TSiteTheme } from '@cio/utils/validation/site';
import { resolveSiteThemeVars } from '@cio/ui/custom/site-builder/theme/site-theme';

const customTheme = (overrides: NonNullable<TSiteTheme['overrides']>): TSiteTheme => ({
  preset: 'custom',
  base: 'saas',
  overrides
});

describe('resolveSiteThemeVars', () => {
  it('keeps the base preset shades when no colour is overridden', () => {
    const base = resolveSiteThemeVars({ preset: 'saas', overrides: {} });
    const custom = resolveSiteThemeVars(customTheme({}));

    expect(custom['--landing-card-soft']).toBe(base['--landing-card-soft']);
    expect(custom['--landing-fg-faint']).toBe(base['--landing-fg-faint']);
  });

  it('re-derives the shades of an overridden colour so a light base can turn dark', () => {
    const vars = resolveSiteThemeVars(
      customTheme({
        '--landing-bg': '#08090a',
        '--landing-card': '#101113',
        '--landing-fg': '#f7f8f8',
        '--landing-border': '#23252a'
      })
    );

    expect(vars['--landing-card-soft']).toContain('var(--landing-card)');
    expect(vars['--landing-fg-faint']).toContain('var(--landing-fg)');
    expect(vars['--landing-button-secondary-fg']).toBe('var(--landing-fg)');
    expect(vars['--landing-border-soft']).toContain('var(--landing-border)');
    expect(vars['--landing-panel-bg-accent']).toContain('var(--landing-bg)');
  });

  it('points tertiary buttons at an overridden accent instead of the platform colour', () => {
    const vars = resolveSiteThemeVars(customTheme({ '--landing-accent': '#7170ff' }));

    expect(vars['--landing-button-tertiary-fg']).toBe('var(--landing-accent)');
  });

  it('drops an invalid override instead of writing it', () => {
    const vars = resolveSiteThemeVars(customTheme({ '--landing-fg': 'red;}' } as never));

    expect(vars['--landing-fg']).not.toContain('red');
    expect(vars['--landing-fg-faint']).not.toContain('var(--landing-fg)');
  });
});

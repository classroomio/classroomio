import { describe, expect, it } from 'vitest';
import type { TSiteTheme } from '@cio/utils/validation/site';
import {
  applyThemePreset,
  clearThemeOverrides,
  countOverrides,
  getFontFamilyName,
  getScaleStepForToken,
  getThemeBase,
  isHexColor,
  requiresPaidPlan,
  setCustomBase,
  setThemeOverride,
  toColorInputValue
} from './theme-utils';

const minimalTheme: TSiteTheme = { preset: 'minimal', overrides: {} };
const customTheme: TSiteTheme = {
  preset: 'custom',
  base: 'bold',
  overrides: { '--landing-accent': '#ff0000', '--landing-radius-card': 'lg' }
};

describe('isHexColor', () => {
  it('accepts 3, 6 and 8 digit hex values', () => {
    expect(isHexColor('#abc')).toBe(true);
    expect(isHexColor('#AABBCC')).toBe(true);
    expect(isHexColor(' #aabbccdd ')).toBe(true);
  });

  it('rejects everything else', () => {
    expect(isHexColor('')).toBe(false);
    expect(isHexColor('aabbcc')).toBe(false);
    expect(isHexColor('#abcd')).toBe(false);
    expect(isHexColor('red')).toBe(false);
  });
});

describe('toColorInputValue', () => {
  it('expands short hex and trims alpha', () => {
    expect(toColorInputValue('#AbC')).toBe('#aabbcc');
    expect(toColorInputValue('#11223344')).toBe('#112233');
  });

  it('falls back to black for non-hex values', () => {
    expect(toColorInputValue('var(--primary)')).toBe('#000000');
    expect(toColorInputValue(undefined)).toBe('#000000');
  });
});

describe('theme presets', () => {
  it('applying a named preset clears overrides', () => {
    expect(applyThemePreset(customTheme, 'saas')).toEqual({ preset: 'saas', overrides: {} });
  });

  it('switching to custom keeps the current base and overrides', () => {
    const next = applyThemePreset({ preset: 'tech', overrides: { '--landing-fg': '#111111' } }, 'custom');

    expect(next).toEqual({ preset: 'custom', base: 'tech', overrides: { '--landing-fg': '#111111' } });
  });

  it('staying on custom keeps the base', () => {
    expect(applyThemePreset(customTheme, 'custom')).toEqual(customTheme);
  });

  it('changing the custom base keeps overrides', () => {
    expect(setCustomBase(customTheme, 'quartz')).toEqual({ ...customTheme, base: 'quartz' });
  });

  it('resolves the base of a custom theme without one to minimal', () => {
    expect(getThemeBase({ preset: 'custom', overrides: {} })).toBe('minimal');
    expect(getThemeBase(minimalTheme)).toBe('minimal');
  });

  it('only quartz is free, custom is always paid', () => {
    expect(requiresPaidPlan('quartz')).toBe(false);
    expect(requiresPaidPlan('bold')).toBe(true);
    expect(requiresPaidPlan('custom')).toBe(true);
  });
});

describe('theme overrides', () => {
  it('sets an override immutably', () => {
    const next = setThemeOverride(minimalTheme, '--landing-accent', '#123456');

    expect(next.overrides).toEqual({ '--landing-accent': '#123456' });
    expect(minimalTheme.overrides).toEqual({});
    expect(next.preset).toBe('minimal');
  });

  it('removes a single override when the value is undefined', () => {
    const next = setThemeOverride(customTheme, '--landing-accent', undefined);

    expect(next.overrides).toEqual({ '--landing-radius-card': 'lg' });
    expect(customTheme.overrides['--landing-accent']).toBe('#ff0000');
  });

  it('clears and counts overrides', () => {
    expect(countOverrides(customTheme)).toBe(2);
    expect(clearThemeOverrides(customTheme)).toEqual({ preset: 'custom', base: 'bold', overrides: {} });
    expect(countOverrides(clearThemeOverrides(customTheme))).toBe(0);
  });
});

describe('token defaults', () => {
  it('reads the family name from a resolved font stack', () => {
    expect(getFontFamilyName('"Space Grotesk", ui-sans-serif, system-ui, sans-serif')).toBe('Space Grotesk');
    expect(getFontFamilyName('inherit')).toBeUndefined();
  });

  it('maps resolved radius and spacing values back to scale steps', () => {
    expect(getScaleStepForToken('--landing-radius-card', '12px')).toBe('lg');
    expect(getScaleStepForToken('--landing-radius-pill', '9999px')).toBe('full');
    expect(getScaleStepForToken('--landing-section-space', '6rem')).toBe('comfortable');
    expect(getScaleStepForToken('--landing-section-space', '5rem')).toBeUndefined();
    expect(getScaleStepForToken('--landing-accent', '#fff')).toBeUndefined();
  });
});

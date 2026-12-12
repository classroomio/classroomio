import { isFreeLandingPageTheme } from '@cio/utils/constants';
import {
  SITE_RADIUS_SCALE,
  SITE_SPACING_SCALE,
  SITE_THEME_RADIUS_TOKENS,
  SITE_THEME_SPACING_TOKENS,
  type TSiteTheme,
  type TSiteThemePreset,
  type TSiteThemeTokenName
} from '@cio/utils/validation/site';

export type SiteThemePresetChoice = TSiteThemePreset | 'custom';

const HEX_COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FALLBACK_COLOR_INPUT_VALUE = '#000000';

const RADIUS_CSS_TO_SCALE: Record<string, (typeof SITE_RADIUS_SCALE)[number]> = {
  '0px': 'none',
  '4px': 'sm',
  '8px': 'md',
  '12px': 'lg',
  '20px': 'xl',
  '9999px': 'full'
};

const SPACING_CSS_TO_SCALE: Record<string, (typeof SITE_SPACING_SCALE)[number]> = {
  '4rem': 'compact',
  '6rem': 'comfortable',
  '8rem': 'spacious'
};

export function isHexColor(value: string): boolean {
  return HEX_COLOR_PATTERN.test(value.trim());
}

/**
 * The 6-digit hex a native colour input accepts. Short and alpha hex values are expanded or trimmed,
 * anything that is not a hex colour falls back to black.
 */
export function toColorInputValue(value: string | undefined): string {
  const trimmed = value?.trim() ?? '';

  if (!isHexColor(trimmed)) return FALLBACK_COLOR_INPUT_VALUE;

  const digits = trimmed.slice(1).toLowerCase();

  if (digits.length === 3) {
    return (
      '#' +
      digits
        .split('')
        .map((digit) => digit + digit)
        .join('')
    );
  }

  return '#' + digits.slice(0, 6);
}

export function getThemeBase(theme: TSiteTheme): TSiteThemePreset {
  if (theme.preset !== 'custom') return theme.preset;

  return theme.base ?? 'minimal';
}

export function requiresPaidPlan(preset: SiteThemePresetChoice): boolean {
  return preset === 'custom' || !isFreeLandingPageTheme(preset);
}

export function countOverrides(theme: TSiteTheme): number {
  return Object.values(theme.overrides ?? {}).filter((value) => value !== undefined).length;
}

/**
 * Selecting a named preset drops every override. Selecting custom keeps the current look as its base
 * and keeps the overrides, so nothing the user set disappears.
 */
export function applyThemePreset(theme: TSiteTheme, preset: SiteThemePresetChoice): TSiteTheme {
  if (preset !== 'custom') return { preset, overrides: {} };

  return { preset: 'custom', base: getThemeBase(theme), overrides: { ...theme.overrides } };
}

export function setCustomBase(theme: TSiteTheme, base: TSiteThemePreset): TSiteTheme {
  return { preset: 'custom', base, overrides: { ...theme.overrides } };
}

export function setThemeOverride(theme: TSiteTheme, token: TSiteThemeTokenName, value: string | undefined): TSiteTheme {
  const overrides: Record<string, string> = { ...theme.overrides };

  if (value === undefined) {
    delete overrides[token];
  } else {
    overrides[token] = value;
  }

  return { ...theme, overrides: overrides as TSiteTheme['overrides'] };
}

export function clearThemeOverrides(theme: TSiteTheme): TSiteTheme {
  return { ...theme, overrides: {} };
}

/**
 * The family name at the head of a resolved font stack, for example `"Inter", ui-sans-serif` gives `Inter`.
 * Stacks that do not name a family (such as `inherit`) give undefined.
 */
export function getFontFamilyName(cssValue: string | undefined): string | undefined {
  const match = cssValue?.match(/^"([^"]+)"/);

  return match?.[1];
}

/**
 * The scale step a resolved radius or spacing value corresponds to, so the segmented control can show the
 * preset default as selected. Values that match no step give undefined.
 */
export function getScaleStepForToken(token: TSiteThemeTokenName, cssValue: string | undefined): string | undefined {
  if (cssValue === undefined) return undefined;

  if ((SITE_THEME_RADIUS_TOKENS as readonly string[]).includes(token)) return RADIUS_CSS_TO_SCALE[cssValue];

  if ((SITE_THEME_SPACING_TOKENS as readonly string[]).includes(token)) return SPACING_CSS_TO_SCALE[cssValue];

  return undefined;
}

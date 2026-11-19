import {
  SITE_MONO_FONT_FAMILIES,
  SITE_THEME_COLOR_TOKENS,
  SITE_THEME_MONO_FONT_TOKENS,
  SITE_THEME_RADIUS_TOKENS,
  SITE_THEME_SPACING_TOKENS,
  SITE_THEME_TEXT_FONT_TOKENS,
  ZSiteThemeOverrides,
  type TSiteTheme,
  type TSiteThemePreset
} from '@cio/utils/validation/site';

import { LANDING_THEME_VARS } from '../../org-landing-page/theme-style';
import { baseTokenVars, type LandingThemeVarName, type LandingThemeVars } from '../../org-landing-page/theme-vars-base';
import type { OrgLandingPageTheme } from '../../org-landing-page/types';

type IsEqual<TLeft, TRight> = [TLeft] extends [TRight] ? ([TRight] extends [TLeft] ? true : false) : false;
type AssertTrue<TValue extends true> = TValue;

/** Compile-time guard: the utils preset list and the org landing page themes must stay the same set. */
export type SitePresetsMatchLandingThemes = AssertTrue<IsEqual<TSiteThemePreset, OrgLandingPageTheme>>;

const SERIF_FONTS: readonly string[] = [
  'Lora',
  'Merriweather',
  'Playfair Display',
  'Source Serif 4',
  'Fraunces',
  'DM Serif Display'
];

const RADIUS_CSS: Record<string, string> = {
  none: '0px',
  sm: '4px',
  md: '8px',
  lg: '12px',
  xl: '20px',
  full: '9999px'
};

const SPACING_CSS: Record<string, string> = {
  compact: '4rem',
  comfortable: '6rem',
  spacious: '8rem'
};

const includesToken = (tokens: readonly string[], token: string) => tokens.includes(token);

function toFontStack(family: string): string {
  if ((SITE_MONO_FONT_FAMILIES as readonly string[]).includes(family)) {
    return '"' + family + '", ui-monospace, SFMono-Regular, monospace';
  }

  const fallback = SERIF_FONTS.includes(family) ? 'ui-serif, Georgia, serif' : 'ui-sans-serif, system-ui, sans-serif';

  return '"' + family + '", ' + fallback;
}

function toCssValue(token: string, value: string): string | undefined {
  if (includesToken(SITE_THEME_COLOR_TOKENS, token)) return value;
  if (includesToken(SITE_THEME_TEXT_FONT_TOKENS, token) || includesToken(SITE_THEME_MONO_FONT_TOKENS, token)) {
    return toFontStack(value);
  }
  if (includesToken(SITE_THEME_RADIUS_TOKENS, token)) return RADIUS_CSS[value];
  if (includesToken(SITE_THEME_SPACING_TOKENS, token)) return SPACING_CSS[value];

  return undefined;
}

/**
 * The org landing page theme whose components, token map and variables a site uses as its base.
 * A custom theme without a base falls back to minimal.
 */
export function resolveSiteBaseTheme(theme: TSiteTheme): OrgLandingPageTheme {
  if (theme.preset !== 'custom') return theme.preset;

  return theme.base ?? 'minimal';
}

/**
 * Preset variables plus the theme's overrides. Each override is re-validated and invalid ones are dropped,
 * so a bad stored value can never reach the style attribute.
 */
export function resolveSiteThemeVars(theme: TSiteTheme): LandingThemeVars {
  const vars: LandingThemeVars = { ...(LANDING_THEME_VARS[resolveSiteBaseTheme(theme)] ?? baseTokenVars) };
  const overrides = (theme.overrides ?? {}) as Record<string, unknown>;
  const shape = ZSiteThemeOverrides.shape as Record<
    string,
    { safeParse: (value: unknown) => { success: boolean; data?: unknown } }
  >;

  for (const [token, rawValue] of Object.entries(overrides)) {
    const parsed = shape[token]?.safeParse(rawValue);
    if (!parsed?.success || typeof parsed.data !== 'string') continue;

    const cssValue = toCssValue(token, parsed.data);
    if (cssValue === undefined) continue;

    vars[token as LandingThemeVarName] = cssValue;

    if (token === '--landing-button-primary-bg') {
      vars['--landing-button-primary-bg-hover'] = 'color-mix(in oklab, ' + cssValue + ' 88%, black)';
    }
  }

  return vars;
}

export function siteThemeStyle(theme: TSiteTheme): string {
  return Object.entries(resolveSiteThemeVars(theme))
    .map(([name, value]) => name + ': ' + value)
    .join('; ');
}

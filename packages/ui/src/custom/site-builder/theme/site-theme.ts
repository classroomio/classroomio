import {
  SITE_MONO_FONT_FAMILIES,
  SITE_THEME_COLOR_TOKENS,
  SITE_THEME_MONO_FONT_TOKENS,
  SITE_THEME_RADIUS_TOKENS,
  SITE_THEME_SPACING_TOKENS,
  SITE_TEXT_FONT_FAMILIES,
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

const GOOGLE_FONTS_STYLESHEET = 'https://fonts.googleapis.com/css2';
const LOADABLE_FONT_FAMILIES: ReadonlySet<string> = new Set([...SITE_TEXT_FONT_FAMILIES, ...SITE_MONO_FONT_FAMILIES]);
const FONT_TOKENS = [...SITE_THEME_TEXT_FONT_TOKENS, ...SITE_THEME_MONO_FONT_TOKENS];
const SANS_AXES = 'wght@400;500;600;700';
const SERIF_AXES = 'ital,wght@0,400;0,500;0,600;0,700;1,400;1,500;1,600;1,700';
const FONT_AXES_OVERRIDES: Record<string, string> = {
  'DM Serif Display': '',
  'Space Mono': 'wght@400;700'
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

const ACCENT_FOREGROUND_REFERENCE = 'var(--landing-accent-fg)';

/**
 * Landing page presets may colour the secondary button for the accent hero it always sat on. Site blocks render on any
 * section background, so a secondary button tied to the accent foreground becomes invisible on light sections; this
 * rebinds it to the section foreground, which the dark and accent section tones already remap.
 */
function withSectionAwareSecondaryButton(vars: LandingThemeVars): LandingThemeVars {
  const foreground = vars['--landing-button-secondary-fg'] ?? '';
  if (!foreground.includes(ACCENT_FOREGROUND_REFERENCE)) return vars;

  return {
    ...vars,
    '--landing-button-secondary-fg': 'var(--landing-fg)',
    '--landing-button-secondary-border': 'color-mix(in oklab, var(--landing-fg) 28%, transparent)',
    '--landing-button-secondary-bg-hover': 'color-mix(in oklab, var(--landing-fg) 6%, transparent)'
  };
}

/**
 * Preset tokens that no override sets directly, re-derived from the overridable token they shade. Without this a
 * custom theme that turns a light base dark keeps the base's light soft cards, faint text and icon tiles.
 */
const DERIVED_FROM_OVERRIDE: Partial<Record<LandingThemeVarName, Partial<Record<LandingThemeVarName, string>>>> = {
  '--landing-accent': {
    '--landing-button-tertiary-fg': 'var(--landing-accent)'
  },
  '--landing-bg': {
    '--landing-panel-bg-accent': 'color-mix(in oklab, var(--landing-accent), var(--landing-bg) 86%)'
  },
  '--landing-card': {
    '--landing-card-soft': 'color-mix(in oklab, var(--landing-card), var(--landing-fg) 4%)'
  },
  '--landing-fg': {
    '--landing-fg-faint': 'color-mix(in oklab, var(--landing-fg), transparent 55%)',
    '--landing-button-secondary-bg': 'color-mix(in oklab, var(--landing-fg) 4%, transparent)',
    '--landing-button-secondary-fg': 'var(--landing-fg)',
    '--landing-button-secondary-bg-hover': 'color-mix(in oklab, var(--landing-fg) 8%, transparent)',
    '--landing-button-tertiary-bg-hover': 'color-mix(in oklab, var(--landing-fg) 6%, transparent)'
  },
  '--landing-border': {
    '--landing-border-soft': 'color-mix(in oklab, var(--landing-border), transparent 35%)',
    '--landing-button-secondary-border': 'var(--landing-border)',
    '--landing-divider': '1px solid var(--landing-border)'
  }
};

/**
 * Preset variables plus the theme's overrides. Each override is re-validated and invalid ones are dropped,
 * so a bad stored value can never reach the style attribute.
 */
export function resolveSiteThemeVars(theme: TSiteTheme): LandingThemeVars {
  const vars: LandingThemeVars = withSectionAwareSecondaryButton({
    ...(LANDING_THEME_VARS[resolveSiteBaseTheme(theme)] ?? baseTokenVars)
  });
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
    Object.assign(vars, DERIVED_FROM_OVERRIDE[token as LandingThemeVarName]);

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

/**
 * Google Fonts stylesheet for the curated families the theme resolves to (heading, body and mono), or null when it
 * resolves to none, e.g. a preset that keeps the system font. Serif families also load their italics because the
 * heading accent renders in italic.
 */
export function siteThemeFontsHref(theme: TSiteTheme): string | null {
  const vars = resolveSiteThemeVars(theme) as Record<string, string | undefined>;
  const families = new Set<string>();

  for (const token of FONT_TOKENS) {
    const family = /^\s*["']([^"']+)["']/.exec(vars[token] ?? '')?.[1];

    if (family && LOADABLE_FONT_FAMILIES.has(family)) families.add(family);
  }

  if (families.size === 0) return null;

  const params = [...families].map((family) => {
    const axes = FONT_AXES_OVERRIDES[family] ?? (SERIF_FONTS.includes(family) ? SERIF_AXES : SANS_AXES);
    const name = family.replaceAll(' ', '+');

    return 'family=' + (axes ? name + ':' + axes : name);
  });

  return GOOGLE_FONTS_STYLESHEET + '?' + params.join('&') + '&display=swap';
}

import { type PluginThemeV1, DEFAULT_LIGHT_THEME_V1, DEFAULT_DARK_THEME_V1 } from '@classroomio/plugin-sdk';

function readCssVar(styles: CSSStyleDeclaration, name: string, fallback: string): string {
  const value = styles.getPropertyValue(name).trim();
  return value || fallback;
}

export function resolveCurrentHostTheme(): PluginThemeV1 {
  if (typeof document === 'undefined') {
    return DEFAULT_LIGHT_THEME_V1;
  }

  const root = document.documentElement;
  const isDark = root.classList.contains('dark');
  const baseTheme = isDark ? DEFAULT_DARK_THEME_V1 : DEFAULT_LIGHT_THEME_V1;
  const rootStyles = window.getComputedStyle(root);
  const bodyFont = document.body ? window.getComputedStyle(document.body).fontFamily : '';
  const radius = rootStyles.getPropertyValue('--radius').trim();
  const locale = root.lang || navigator.language || baseTheme.locale;
  const direction = root.dir === 'rtl' ? 'rtl' : 'ltr';
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  return {
    ...baseTheme,
    direction,
    locale,
    reducedMotion,
    tokens: {
      background: readCssVar(rootStyles, '--background', baseTheme.tokens.background),
      surface: readCssVar(rootStyles, '--card', baseTheme.tokens.surface),
      surfaceMuted: readCssVar(rootStyles, '--muted', baseTheme.tokens.surfaceMuted),
      foreground: readCssVar(rootStyles, '--foreground', baseTheme.tokens.foreground),
      foregroundMuted: readCssVar(rootStyles, '--muted-foreground', baseTheme.tokens.foregroundMuted),
      border: readCssVar(rootStyles, '--border', baseTheme.tokens.border),
      accent: readCssVar(rootStyles, '--primary', baseTheme.tokens.accent),
      accentForeground: readCssVar(rootStyles, '--primary-foreground', baseTheme.tokens.accentForeground),
      destructive: readCssVar(rootStyles, '--destructive', baseTheme.tokens.destructive),
      radiusSmall: radius ? `calc(${radius} - 4px)` : baseTheme.tokens.radiusSmall,
      radiusMedium: radius ? `calc(${radius} - 2px)` : baseTheme.tokens.radiusMedium,
      radiusLarge: radius || baseTheme.tokens.radiusLarge,
      fontSans: bodyFont || readCssVar(rootStyles, '--font-sans', baseTheme.tokens.fontSans),
      fontMono: readCssVar(rootStyles, '--font-mono', baseTheme.tokens.fontMono)
    }
  };
}

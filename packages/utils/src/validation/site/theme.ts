import * as z from 'zod';

export const SITE_THEME_PRESETS = [
  'minimal',
  'bold',
  'classic',
  'saas',
  'tech',
  'studio',
  'corporate',
  'terminal',
  'editorial',
  'vibrant',
  'quartz'
] as const;
export type TSiteThemePreset = (typeof SITE_THEME_PRESETS)[number];

export const SITE_THEME_COLOR_TOKENS = [
  '--landing-bg',
  '--landing-bg-section',
  '--landing-card',
  '--landing-fg',
  '--landing-fg-muted',
  '--landing-border',
  '--landing-accent',
  '--landing-accent-fg',
  '--landing-button-primary-bg',
  '--landing-button-primary-fg',
  '--landing-dark-bg',
  '--landing-dark-fg'
] as const;
export const SITE_THEME_TEXT_FONT_TOKENS = ['--landing-font-heading', '--landing-font-body'] as const;
export const SITE_THEME_MONO_FONT_TOKENS = ['--landing-mono-family'] as const;
export const SITE_THEME_RADIUS_TOKENS = ['--landing-radius-card', '--landing-radius-pill'] as const;
export const SITE_THEME_SPACING_TOKENS = ['--landing-section-space'] as const;

export const SITE_THEME_TOKEN_NAMES = [
  ...SITE_THEME_COLOR_TOKENS,
  ...SITE_THEME_TEXT_FONT_TOKENS,
  ...SITE_THEME_MONO_FONT_TOKENS,
  ...SITE_THEME_RADIUS_TOKENS,
  ...SITE_THEME_SPACING_TOKENS
] as const;
export type TSiteThemeTokenName = (typeof SITE_THEME_TOKEN_NAMES)[number];

export const SITE_TEXT_FONT_FAMILIES = [
  'Inter',
  'Geist',
  'DM Sans',
  'Manrope',
  'Space Grotesk',
  'Plus Jakarta Sans',
  'Poppins',
  'Montserrat',
  'Work Sans',
  'Outfit',
  'Lora',
  'Merriweather',
  'Playfair Display',
  'Source Serif 4',
  'Fraunces',
  'DM Serif Display'
] as const;
export const SITE_MONO_FONT_FAMILIES = [
  'JetBrains Mono',
  'IBM Plex Mono',
  'Fira Code',
  'Space Mono',
  'Geist Mono'
] as const;
export const SITE_RADIUS_SCALE = ['none', 'sm', 'md', 'lg', 'xl', 'full'] as const;
export const SITE_SPACING_SCALE = ['compact', 'comfortable', 'spacious'] as const;

const ZSiteColor = z.string().regex(/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i, { message: 'Use a hex colour' });

function tokenShape<const TNames extends readonly string[], TSchema extends z.ZodType>(names: TNames, schema: TSchema) {
  return Object.fromEntries(names.map((name) => [name, schema.optional()])) as Record<
    TNames[number],
    z.ZodOptional<TSchema>
  >;
}

export const ZSiteThemeOverrides = z.strictObject({
  ...tokenShape(SITE_THEME_COLOR_TOKENS, ZSiteColor),
  ...tokenShape(SITE_THEME_TEXT_FONT_TOKENS, z.enum(SITE_TEXT_FONT_FAMILIES)),
  ...tokenShape(SITE_THEME_MONO_FONT_TOKENS, z.enum(SITE_MONO_FONT_FAMILIES)),
  ...tokenShape(SITE_THEME_RADIUS_TOKENS, z.enum(SITE_RADIUS_SCALE)),
  ...tokenShape(SITE_THEME_SPACING_TOKENS, z.enum(SITE_SPACING_SCALE))
});
export type TSiteThemeOverrides = z.infer<typeof ZSiteThemeOverrides>;

export const ZSiteTheme = z
  .object({
    preset: z.union([z.enum(SITE_THEME_PRESETS), z.literal('custom')]),
    base: z.enum(SITE_THEME_PRESETS).optional(),
    overrides: ZSiteThemeOverrides.default({})
  })
  .refine((theme) => theme.preset === 'custom' || theme.base === undefined, {
    path: ['base'],
    message: 'Only a custom theme has a base preset'
  });
export type TSiteTheme = z.infer<typeof ZSiteTheme>;

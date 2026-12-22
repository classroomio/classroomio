import * as z from 'zod';

export const KB_SITE_LAYOUTS = ['hub', 'docs', 'section', 'page'] as const;
export const KB_SITE_BREADCRUMB_STYLES = ['auto', 'full', 'collapsed', 'back'] as const;
export const KB_SITE_THEMES = [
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

export const KB_SITE_HERO_STYLES = ['gradient', 'image', 'plain'] as const;
export const KB_SITE_MAX_POPULAR_SEARCHES = 6;

export const ZKbSiteLayout = z.enum(KB_SITE_LAYOUTS);
export const ZKbSiteHeroStyle = z.enum(KB_SITE_HERO_STYLES);
export const ZKbSiteBreadcrumbStyle = z.enum(KB_SITE_BREADCRUMB_STYLES);
export const ZKbSiteTheme = z.enum(KB_SITE_THEMES);

/**
 * The help center home page. The hero image is a photo id from the curated cover gallery, never a free URL.
 * The support link must be https or mailto so it cannot run script.
 */
export const ZKbSiteHome = z.object({
  hero: ZKbSiteHeroStyle,
  heroImage: z
    .string()
    .regex(/^[0-9a-f-]{8,60}$/)
    .nullable(),
  colorfulTopics: z.boolean(),
  greeting: z.boolean(),
  popularSearches: z.array(z.string().trim().min(1).max(40)).max(KB_SITE_MAX_POPULAR_SEARCHES),
  supportUrl: z
    .string()
    .trim()
    .max(300)
    .regex(/^(https:\/\/|mailto:)\S+$/)
    .nullable()
});

/**
 * How public kb pages render on the academy site. A null theme follows the landing page theme;
 * a null accent keeps the theme's own accent.
 */
export const ZKbSiteSettings = z.object({
  layout: ZKbSiteLayout,
  theme: ZKbSiteTheme.nullable(),
  accent: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable(),
  breadcrumbs: ZKbSiteBreadcrumbStyle,
  home: ZKbSiteHome
});

export type TKbSiteLayout = z.infer<typeof ZKbSiteLayout>;
export type TKbSiteBreadcrumbStyle = z.infer<typeof ZKbSiteBreadcrumbStyle>;
export type TKbSiteTheme = z.infer<typeof ZKbSiteTheme>;
export type TKbSiteHeroStyle = z.infer<typeof ZKbSiteHeroStyle>;
export type TKbSiteHome = z.infer<typeof ZKbSiteHome>;
export type TKbSiteSettings = z.infer<typeof ZKbSiteSettings>;

export const DEFAULT_KB_SITE_HOME: TKbSiteHome = {
  hero: 'gradient',
  heroImage: null,
  colorfulTopics: true,
  greeting: true,
  popularSearches: [],
  supportUrl: null
};

export const DEFAULT_KB_SITE_SETTINGS: TKbSiteSettings = {
  layout: 'hub',
  theme: null,
  accent: null,
  breadcrumbs: 'auto',
  home: DEFAULT_KB_SITE_HOME
};

function normalizeKbSiteHome(value: unknown): TKbSiteHome {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const shape = ZKbSiteHome.shape;
  const hero = shape.hero.safeParse(record.hero);
  const heroImage = shape.heroImage.safeParse(record.heroImage);
  const colorfulTopics = shape.colorfulTopics.safeParse(record.colorfulTopics);
  const greeting = shape.greeting.safeParse(record.greeting);
  const popularSearches = shape.popularSearches.safeParse(record.popularSearches);
  const supportUrl = shape.supportUrl.safeParse(record.supportUrl);

  return {
    hero: hero.success ? hero.data : DEFAULT_KB_SITE_HOME.hero,
    heroImage: heroImage.success ? heroImage.data : DEFAULT_KB_SITE_HOME.heroImage,
    colorfulTopics: colorfulTopics.success ? colorfulTopics.data : DEFAULT_KB_SITE_HOME.colorfulTopics,
    greeting: greeting.success ? greeting.data : DEFAULT_KB_SITE_HOME.greeting,
    popularSearches: popularSearches.success ? popularSearches.data : DEFAULT_KB_SITE_HOME.popularSearches,
    supportUrl: supportUrl.success ? supportUrl.data : DEFAULT_KB_SITE_HOME.supportUrl
  };
}

/**
 * Reads stored settings field by field, falling back to the default for anything missing or invalid,
 * so an older or partial record never breaks the public site.
 */
export function normalizeKbSiteSettings(value: unknown): TKbSiteSettings {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const layout = ZKbSiteLayout.safeParse(record.layout);
  const theme = ZKbSiteTheme.nullable().safeParse(record.theme);
  const accent = ZKbSiteSettings.shape.accent.safeParse(record.accent);
  const breadcrumbs = ZKbSiteBreadcrumbStyle.safeParse(record.breadcrumbs);

  return {
    layout: layout.success ? layout.data : DEFAULT_KB_SITE_SETTINGS.layout,
    theme: theme.success ? theme.data : DEFAULT_KB_SITE_SETTINGS.theme,
    accent: accent.success ? accent.data : DEFAULT_KB_SITE_SETTINGS.accent,
    breadcrumbs: breadcrumbs.success ? breadcrumbs.data : DEFAULT_KB_SITE_SETTINGS.breadcrumbs,
    home: normalizeKbSiteHome(record.home)
  };
}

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

export const KB_SITE_HERO_STYLES = ['silk', 'aurora', 'dots', 'image'] as const;
export const KB_SITE_SILK_PRESETS = ['accent', 'ocean', 'sunset', 'violet', 'forest', 'midnight'] as const;
export const KB_SITE_MAX_POPULAR_SEARCHES = 6;

export const KB_SITE_DEFAULT_PATH = 'help';
export const KB_SITE_NAME_MAX_LENGTH = 60;

/**
 * First path segments the academy site already serves, so a help site address can never shadow them.
 * Keep in step with the dashboard's top-level routes and static folders and the tenant router prefixes.
 */
export const KB_SITE_RESERVED_PATHS = [
  '404',
  'activity',
  'api',
  'ask',
  'auth-failed',
  'claim',
  'cohorts',
  'course',
  'courses',
  'csp-report',
  'dashboard',
  'discussions',
  'embeds',
  'fonts',
  'forgot',
  'hls',
  'home',
  'images',
  'ingest',
  'invite',
  'join-academy',
  'js',
  'kb',
  'learning-paths',
  'lms',
  'login',
  'logout',
  'mcp',
  'oauth',
  'onboarding',
  'org',
  'organizations',
  'pages',
  'paths',
  'people',
  'profile',
  'proxy',
  'reset',
  'robots.txt',
  'signup',
  'sitemap.xml',
  'student-home',
  't',
  'verify',
  'verify-email-error',
  'widget-preview',
  'widgets',
  'zohoverify'
] as const;

const KB_SITE_PATH_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

/** Whether a path segment can be a help site address: a short lowercase slug the academy does not already use. */
export function isKbSitePathAvailable(path: string): boolean {
  if (!KB_SITE_PATH_PATTERN.test(path)) return false;
  if (path.startsWith('api')) return false;

  return !(KB_SITE_RESERVED_PATHS as readonly string[]).includes(path);
}

export const ZKbSitePath = z
  .string()
  .trim()
  .toLowerCase()
  .refine(isKbSitePathAvailable, { message: 'kb.site_settings.address.path_invalid' });

/** Where the help site lives on the academy domain, and the name its header shows next to the academy name. */
export const ZKbSiteAddress = z.object({
  path: ZKbSitePath,
  name: z
    .string()
    .trim()
    .max(KB_SITE_NAME_MAX_LENGTH)
    .nullable()
    .transform((name) => name || null)
});

/**
 * What the public site shows besides the pages. Ask AI is stored now and read by the Ask AI feature.
 * With search indexing off, every help page is noindex, left out of the sitemap and disallowed in robots.txt.
 */
export const ZKbSiteFeatures = z.object({
  askAi: z.boolean(),
  relatedCourses: z.boolean(),
  showUpdated: z.boolean(),
  searchIndexing: z.boolean()
});

export const ZKbSiteLayout = z.enum(KB_SITE_LAYOUTS);
export const ZKbSiteHeroStyle = z.enum(KB_SITE_HERO_STYLES);
export const ZKbSiteSilkPreset = z.enum(KB_SITE_SILK_PRESETS);
export const ZKbSiteBreadcrumbStyle = z.enum(KB_SITE_BREADCRUMB_STYLES);
export const ZKbSiteTheme = z.enum(KB_SITE_THEMES);

/**
 * The help center home page. The hero image is a photo id from the curated cover gallery, never a free URL.
 * The Silk preset picks the gradient the Silk hero draws; `accent` follows the site accent.
 * The support link must be https or mailto so it cannot run script.
 */
export const ZKbSiteHome = z.object({
  hero: ZKbSiteHeroStyle,
  silkPreset: ZKbSiteSilkPreset,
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
  home: ZKbSiteHome,
  address: ZKbSiteAddress,
  features: ZKbSiteFeatures
});

export type TKbSiteLayout = z.infer<typeof ZKbSiteLayout>;
export type TKbSiteBreadcrumbStyle = z.infer<typeof ZKbSiteBreadcrumbStyle>;
export type TKbSiteTheme = z.infer<typeof ZKbSiteTheme>;
export type TKbSiteHeroStyle = z.infer<typeof ZKbSiteHeroStyle>;
export type TKbSiteSilkPreset = z.infer<typeof ZKbSiteSilkPreset>;
export type TKbSiteHome = z.infer<typeof ZKbSiteHome>;
export type TKbSiteAddress = z.infer<typeof ZKbSiteAddress>;
export type TKbSiteFeatures = z.infer<typeof ZKbSiteFeatures>;
export type TKbSiteSettings = z.infer<typeof ZKbSiteSettings>;

export const DEFAULT_KB_SITE_HOME: TKbSiteHome = {
  hero: 'silk',
  silkPreset: 'accent',
  heroImage: null,
  colorfulTopics: true,
  greeting: true,
  popularSearches: [],
  supportUrl: null
};

export const DEFAULT_KB_SITE_ADDRESS: TKbSiteAddress = {
  path: KB_SITE_DEFAULT_PATH,
  name: null
};

export const DEFAULT_KB_SITE_FEATURES: TKbSiteFeatures = {
  askAi: false,
  relatedCourses: true,
  showUpdated: true,
  searchIndexing: true
};

export const DEFAULT_KB_SITE_SETTINGS: TKbSiteSettings = {
  layout: 'hub',
  theme: null,
  accent: null,
  breadcrumbs: 'auto',
  home: DEFAULT_KB_SITE_HOME,
  address: DEFAULT_KB_SITE_ADDRESS,
  features: DEFAULT_KB_SITE_FEATURES
};

function normalizeKbSiteAddress(value: unknown): TKbSiteAddress {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const path = ZKbSitePath.safeParse(record.path);
  const name = ZKbSiteAddress.shape.name.safeParse(record.name);

  return {
    path: path.success ? path.data : DEFAULT_KB_SITE_ADDRESS.path,
    name: name.success ? name.data : DEFAULT_KB_SITE_ADDRESS.name
  };
}

function normalizeKbSiteFeatures(value: unknown): TKbSiteFeatures {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const pick = (key: keyof TKbSiteFeatures) =>
    typeof record[key] === 'boolean' ? (record[key] as boolean) : DEFAULT_KB_SITE_FEATURES[key];

  return {
    askAi: pick('askAi'),
    relatedCourses: pick('relatedCourses'),
    showUpdated: pick('showUpdated'),
    searchIndexing: pick('searchIndexing')
  };
}

function normalizeKbSiteHome(value: unknown): TKbSiteHome {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const shape = ZKbSiteHome.shape;
  const hero = shape.hero.safeParse(record.hero);
  const silkPreset = shape.silkPreset.safeParse(record.silkPreset);
  const heroImage = shape.heroImage.safeParse(record.heroImage);
  const colorfulTopics = shape.colorfulTopics.safeParse(record.colorfulTopics);
  const greeting = shape.greeting.safeParse(record.greeting);
  const popularSearches = shape.popularSearches.safeParse(record.popularSearches);
  const supportUrl = shape.supportUrl.safeParse(record.supportUrl);

  return {
    hero: hero.success ? hero.data : DEFAULT_KB_SITE_HOME.hero,
    silkPreset: silkPreset.success ? silkPreset.data : DEFAULT_KB_SITE_HOME.silkPreset,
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
    home: normalizeKbSiteHome(record.home),
    address: normalizeKbSiteAddress(record.address),
    features: normalizeKbSiteFeatures(record.features)
  };
}

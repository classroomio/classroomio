import { randomUUID } from 'node:crypto';

import {
  SITE_BLOCK_DEFINITIONS,
  SITE_DOCUMENT_VERSION,
  SITE_THEME_PRESETS,
  ZSiteChrome,
  ZSiteFooter,
  ZSiteHeader,
  ZSiteImage,
  ZSiteLink,
  ZSitePageDocument,
  ZSiteTheme,
  type TSiteBlockType,
  type TSiteChrome,
  type TSiteLink,
  type TSitePageDocument,
  type TSiteSection,
  type TSiteTheme,
  type TSiteThemePreset
} from '@cio/utils/validation/site';

const STARTER_THEME_FALLBACK: TSiteThemePreset = 'quartz';

type TStarterSource = { name: string; avatarUrl: string | null; landingpage: unknown };

export type TStarterSite = { theme: TSiteTheme; chrome: TSiteChrome; homeDocument: TSitePageDocument };

type TRecord = Record<string, unknown>;

function asRecord(value: unknown): TRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as TRecord) : {};
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function newNodeId(): string {
  return randomUUID();
}

/**
 * Maps a stored landing-page href to a site link, or null when it has no equivalent.
 */
function toSiteLink(href: unknown): TSiteLink | null {
  const value = asString(href)?.trim();

  if (!value) return null;

  const candidate = (() => {
    if (/^https?:\/\//i.test(value)) return { kind: 'url', value };
    if (/^mailto:/i.test(value)) return { kind: 'email', value: value.slice('mailto:'.length) };
    if (/^tel:/i.test(value)) return { kind: 'tel', value: value.slice('tel:'.length) };
    if (value.startsWith('#')) return { kind: 'anchor', value: value.slice(1) };
    if (value.startsWith('/')) return { kind: 'page', value: value.replace(/^\/+|\/+$/g, '') };

    return null;
  })();

  const parsed = ZSiteLink.safeParse(candidate);

  return parsed.success ? parsed.data : null;
}

function toButton(action: unknown, variant: 'primary' | 'secondary') {
  const record = asRecord(action);
  const label = asString(record.label);
  const link = toSiteLink(record.href);

  if (!label || !link) return null;

  return { id: newNodeId(), label, link, variant };
}

function defaultBlockProps(type: TSiteBlockType): Record<string, unknown> {
  return SITE_BLOCK_DEFINITIONS[type].defaultProps as Record<string, unknown>;
}

function buildSection(blocks: Array<{ type: TSiteBlockType; variant?: string; props: Record<string, unknown> }>) {
  return {
    id: newNodeId(),
    kind: 'section' as const,
    style: { background: 'none' as const, paddingY: { desktop: 'lg' as const }, width: 'contained' as const },
    columns: [
      {
        id: newNodeId(),
        kind: 'column' as const,
        blocks: blocks.map((block) => ({ id: newNodeId(), kind: 'block' as const, ...block }))
      }
    ]
  };
}

function buildHeroSection(landingpage: TRecord): TSiteSection {
  const hero = asRecord(landingpage.hero);
  const image = ZSiteImage.safeParse({ url: asString(hero.image) });
  const buttons = [toButton(hero.primaryAction, 'primary'), toButton(hero.secondaryAction, 'secondary')].filter(
    (button) => button !== null
  );
  const stats = asArray(hero.stats).flatMap((stat) => {
    const record = asRecord(stat);
    const value = asString(record.value);
    const label = asString(record.label);

    return value && label ? [{ id: newNodeId(), value, label }] : [];
  });

  return buildSection([
    {
      type: 'hero',
      variant: image.success ? 'split' : 'centered',
      props: {
        ...defaultBlockProps('hero'),
        eyebrow: asString(hero.eyebrow),
        title: asString(hero.heading),
        text: asString(hero.subheading),
        image: image.success ? image.data : undefined,
        buttons,
        stats: stats.slice(0, 4)
      }
    }
  ]) as TSiteSection;
}

function buildCoursesSection(landingpage: TRecord): TSiteSection {
  const legacyCourses = asRecord(landingpage.courses);

  return buildSection([
    {
      type: 'course-grid',
      variant: 'grid',
      props: { ...defaultBlockProps('course-grid'), title: asString(legacyCourses.title) }
    }
  ]) as TSiteSection;
}

function buildChrome(source: TStarterSource, landingpage: TRecord): TSiteChrome {
  const logoImage = ZSiteImage.safeParse({ url: source.avatarUrl ?? undefined });
  const navItems = asArray(landingpage.navItems).flatMap((item) => {
    const record = asRecord(item);
    const label = asString(record.label);
    const link = toSiteLink(record.href);

    return label && link ? [{ id: newNodeId(), kind: 'link' as const, label, link }] : [];
  });
  const footer = asRecord(landingpage.footer);
  const brand = asRecord(footer.brand);
  const bottom = asRecord(footer.bottom);

  const mapFooterLinks = (links: unknown) =>
    asArray(links).flatMap((link) => {
      const record = asRecord(link);
      const label = asString(record.label);
      const target = toSiteLink(record.href);

      return label && target ? [{ id: newNodeId(), label, link: target }] : [];
    });

  const header = ZSiteHeader.safeParse({
    logo: { text: source.name, image: logoImage.success ? logoImage.data : undefined },
    items: navItems.slice(0, 8)
  });

  const parsedFooter = ZSiteFooter.safeParse({
    brand: {
      tagline: asString(brand.tagline),
      copyright: asString(brand.copyright),
      socials: asArray(brand.socials).flatMap((social) => {
        const record = asRecord(social);

        return [{ platform: record.platform, href: record.href }];
      })
    },
    columns: asArray(footer.columns)
      .slice(0, 5)
      .map((column) => {
        const record = asRecord(column);
        const cta = asRecord(record.cta);
        const ctaLink = toSiteLink(cta.href);
        const ctaLabel = asString(cta.label);

        return {
          id: newNodeId(),
          heading: asString(record.heading) ?? '',
          links: mapFooterLinks(record.links),
          cta: ctaLabel && ctaLink ? { label: ctaLabel, link: ctaLink } : undefined
        };
      }),
    bottom: { text: asString(bottom.text), links: mapFooterLinks(bottom.links) }
  });

  return ZSiteChrome.parse({
    header: header.success ? header.data : {},
    footer: parsedFooter.success ? parsedFooter.data : {},
    profile: { name: source.name }
  });
}

/**
 * Converter stub: builds the starting site for an org from its legacy `landingpage` JSON. The theme becomes the preset,
 * the hero and courses become HOME sections, and the nav and footer become the shared chrome. Layer 6 replaces this with
 * the full per-theme converter.
 */
export function buildStarterSite(source: TStarterSource): TStarterSite {
  const landingpage = asRecord(source.landingpage);
  const storedTheme = asString(landingpage.theme);
  const preset = SITE_THEME_PRESETS.find((candidate) => candidate === storedTheme) ?? STARTER_THEME_FALLBACK;
  const theme = ZSiteTheme.parse({ preset });
  const homeDocument = ZSitePageDocument.safeParse({
    version: SITE_DOCUMENT_VERSION,
    sections: [buildHeroSection(landingpage), buildCoursesSection(landingpage)]
  });

  return {
    theme,
    chrome: buildChrome(source, landingpage),
    homeDocument: homeDocument.success ? homeDocument.data : { version: SITE_DOCUMENT_VERSION, sections: [] }
  };
}

export function buildSystemPageDocument(blockTypes: TSiteBlockType[]): TSitePageDocument {
  const sections = blockTypes.map((type) => buildSection([{ type, props: defaultBlockProps(type) }])) as TSiteSection[];

  return ZSitePageDocument.parse({ version: SITE_DOCUMENT_VERSION, sections });
}

import { SITE_THEME_PRESETS, ZSiteChrome, ZSiteImage, ZSiteLink, ZSiteSection, ZSiteTheme } from '../validation/site';
import type { TSiteChrome, TSiteLink, TSitePageDocument, TSiteTheme, TSiteThemePreset } from '../validation/site';
import { SITE_EMBED_CODE_MAX_LENGTH } from '../validation/site/blocks/embed';
import { normalizeLandingPageSettings } from '../validation/org-landing-page';
import type { FooterColumnLink, OrgLandingPageJson } from '../validation/org-landing-page';
import {
  SITE_HEADLINE_MAX,
  SITE_LABEL_MAX,
  SITE_PARAGRAPH_MAX,
  clipSiteText,
  createSiteDocumentBuilder,
  type TSiteDocumentBuilder
} from './builders';

const FALLBACK_THEME_PRESET: TSiteThemePreset = 'quartz';
const LANDING_PAGE_COURSE_LIMIT = 4;
const DEFAULT_EMBED_HEIGHT = 400;
const HEADER_ITEMS_MAX = 8;
const FOOTER_COLUMNS_MAX = 5;
const FOOTER_BOTTOM_LINKS_MAX = 8;
const PROFILE_SAME_AS_MAX = 10;

export type TLandingPageSource = { name: string; avatarUrl: string | null; landingpage: unknown };

/**
 * Text the legacy page took from dashboard translations rather than from the stored JSON. A conversion writes it as the author's own text.
 */
export type TLandingPageConversionCopy = { catalogHeading: string; browseCourses: string };

export const DEFAULT_LANDING_PAGE_CONVERSION_COPY: TLandingPageConversionCopy = {
  catalogHeading: 'Courses',
  browseCourses: 'View more'
};

export type TConvertedLandingPage = {
  theme: TSiteTheme;
  chrome: TSiteChrome;
  homeDocument: TSitePageDocument;
};

/**
 * Maps a stored landing-page href to a site link. Returns null when the href has no equivalent: an empty or `#` link,
 * a path with a query string or uppercase segments, or a scheme the link kinds do not cover.
 */
export function landingHrefToSiteLink(href: string | undefined): TSiteLink | null {
  const value = href?.trim();

  if (!value) return null;

  const candidate = (() => {
    if (/^https?:\/\//i.test(value)) return { kind: 'url', value };
    if (/^mailto:/i.test(value)) return { kind: 'email', value: value.slice('mailto:'.length) };
    if (/^tel:/i.test(value)) return { kind: 'tel', value: value.slice('tel:'.length) };
    if (value.startsWith('#')) return { kind: 'anchor', value: value.slice(1) };
    if (value.startsWith('//')) return null;

    const path = value.replace(/^\.?\/+|\/+$/g, '');
    const courseMatch = /^course\/([^/]+)$/.exec(path);

    if (courseMatch) return { kind: 'course', value: courseMatch[1] };

    return { kind: 'page', value: path };
  })();

  const parsed = ZSiteLink.safeParse(candidate);

  return parsed.success ? parsed.data : null;
}

function toButton(
  builder: TSiteDocumentBuilder,
  action: { label: string; href: string } | undefined,
  variant: 'primary' | 'secondary'
) {
  const link = landingHrefToSiteLink(action?.href);

  if (!action?.label || !link) return null;

  return builder.button(action.label, link, variant);
}

function buildHeroSection(builder: TSiteDocumentBuilder, landing: OrgLandingPageJson) {
  const { hero } = landing;
  const image = ZSiteImage.safeParse({ url: hero.image, alt: clipSiteText(hero.heading, 300) });
  const buttons = [
    toButton(builder, hero.primaryAction, 'primary'),
    toButton(builder, hero.secondaryAction, 'secondary')
  ]
    .filter((button) => button !== null)
    .slice(0, 2);
  const stats = (hero.stats ?? []).map((stat) => ({
    id: builder.itemId('stat'),
    value: clipSiteText(stat.value, SITE_LABEL_MAX),
    label: clipSiteText(stat.label, SITE_LABEL_MAX)
  }));

  return builder.section(
    [
      [
        builder.block(
          'hero',
          {
            ...(hero.eyebrow ? { eyebrow: clipSiteText(hero.eyebrow, SITE_LABEL_MAX) } : {}),
            title: clipSiteText(hero.heading, SITE_HEADLINE_MAX),
            text: clipSiteText(hero.subheading, SITE_PARAGRAPH_MAX),
            ...(image.success ? { image: image.data } : {}),
            buttons,
            stats
          },
          { id: 'home-hero' }
        )
      ]
    ],
    { id: 'home-hero-section', width: 'full', paddingY: 'none' }
  );
}

function buildCoursesSection(builder: TSiteDocumentBuilder, copy: TLandingPageConversionCopy) {
  return builder.section(
    [
      [
        builder.block(
          'course-grid',
          {
            title: clipSiteText(copy.catalogHeading, SITE_HEADLINE_MAX),
            query: { source: 'all', sort: 'featured', limit: LANDING_PAGE_COURSE_LIMIT }
          },
          { id: 'home-courses' }
        ),
        builder.block('button-group', {
          items: [builder.button(copy.browseCourses, { kind: 'page', value: 'courses' }, 'secondary')],
          align: 'center'
        })
      ]
    ],
    { id: 'home-courses-section', anchor: 'courses', paddingY: 'lg' }
  );
}

function buildLinksSection(builder: TSiteDocumentBuilder, landing: OrgLandingPageJson) {
  const { links } = landing;

  if (!links || links.enabled === false || links.cards.length === 0) return null;

  const items = links.cards.map((card) => {
    const link = landingHrefToSiteLink(card.href);

    return {
      id: builder.itemId('link'),
      icon: card.icon,
      title: clipSiteText(card.title, SITE_LABEL_MAX),
      ...(card.description ? { text: clipSiteText(card.description, SITE_PARAGRAPH_MAX) } : {}),
      ...(link ? { link } : {})
    };
  });

  return builder.section(
    [
      [
        builder.block(
          'feature-grid',
          {
            title: clipSiteText(links.heading, SITE_HEADLINE_MAX),
            ...(links.description ? { subtitle: clipSiteText(links.description, SITE_PARAGRAPH_MAX) } : {}),
            columns: items.length >= 3 ? 3 : 2,
            items
          },
          { id: 'home-links', variant: 'cards' }
        )
      ]
    ],
    { id: 'home-links-section', anchor: 'resources', paddingY: 'lg' }
  );
}

function readEmbedHeight(code: string): number {
  const height = Number(/height\s*=\s*["']?(\d{2,4})/i.exec(code)?.[1]);

  return Number.isInteger(height) && height >= 100 && height <= 1200 ? height : DEFAULT_EMBED_HEIGHT;
}

function buildEmbedSection(builder: TSiteDocumentBuilder, landing: OrgLandingPageJson) {
  const { embed } = landing;

  if (!embed || embed.enabled === false) return null;

  const code = embed.code.trim();

  if (!code || code.length > SITE_EMBED_CODE_MAX_LENGTH) return null;

  const secondary = toButton(builder, embed.secondaryAction, 'secondary');

  return builder.section(
    [
      [
        builder.block('heading', {
          title: clipSiteText(embed.title, SITE_HEADLINE_MAX),
          ...(embed.description ? { subtitle: clipSiteText(embed.description, SITE_PARAGRAPH_MAX) } : {}),
          level: 2
        }),
        builder.block('embed', { code, height: readEmbedHeight(code) }, { id: 'home-embed' }),
        ...(secondary ? [builder.block('button-group', { items: [secondary], align: 'left' })] : [])
      ]
    ],
    { id: 'home-embed-section', anchor: 'embed', paddingY: 'lg' }
  );
}

function buildCalloutSection(builder: TSiteDocumentBuilder, landing: OrgLandingPageJson) {
  const { callout } = landing;

  if (!callout || callout.enabled === false) return null;

  const action = toButton(builder, callout.action, 'primary');

  return builder.section(
    [
      [
        builder.block(
          'cta-band',
          {
            title: clipSiteText(callout.heading, SITE_HEADLINE_MAX),
            ...(callout.description ? { text: clipSiteText(callout.description, SITE_PARAGRAPH_MAX) } : {}),
            buttons: action ? [action] : [],
            align: 'center',
            tone: 'accent'
          },
          { id: 'home-callout' }
        )
      ]
    ],
    { id: 'home-callout-section', anchor: 'get-started', paddingY: 'lg' }
  );
}

function buildChrome(source: TLandingPageSource, landing: OrgLandingPageJson): TSiteChrome {
  const logoImage = ZSiteImage.safeParse({ url: source.avatarUrl ?? undefined, alt: clipSiteText(source.name, 300) });
  const items = landing.navItems.flatMap((item, index) => {
    const link = landingHrefToSiteLink(item.href);

    return link
      ? [{ id: `nav-${index + 1}`, kind: 'link' as const, label: clipSiteText(item.label, SITE_LABEL_MAX), link }]
      : [];
  });
  const { footer } = landing;

  const mapFooterLinks = (links: FooterColumnLink[], idPrefix: string, max: number) =>
    links
      .flatMap((link, index) => {
        const target = landingHrefToSiteLink(link.href);

        return target
          ? [{ id: `${idPrefix}-${index + 1}`, label: clipSiteText(link.label, SITE_LABEL_MAX), link: target }]
          : [];
      })
      .slice(0, max);

  const socials = footer.brand.socials.filter((social) => /^https:\/\//i.test(social.href));

  return ZSiteChrome.parse({
    header: {
      logo: {
        text: clipSiteText(source.name, SITE_LABEL_MAX),
        ...(logoImage.success ? { image: logoImage.data } : {})
      },
      items: items.slice(0, HEADER_ITEMS_MAX)
    },
    footer: {
      brand: {
        ...(footer.brand.tagline ? { tagline: clipSiteText(footer.brand.tagline, SITE_PARAGRAPH_MAX) } : {}),
        ...(footer.brand.copyright ? { copyright: clipSiteText(footer.brand.copyright, SITE_LABEL_MAX) } : {}),
        socials: socials.slice(0, 8)
      },
      columns: footer.columns.slice(0, FOOTER_COLUMNS_MAX).map((column, index) => {
        const ctaLink = landingHrefToSiteLink(column.cta?.href);

        return {
          id: `footer-col-${index + 1}`,
          heading: clipSiteText(column.heading, SITE_LABEL_MAX),
          links: mapFooterLinks(column.links, `footer-col-${index + 1}-link`, 12),
          ...(column.cta && ctaLink
            ? { cta: { label: clipSiteText(column.cta.label, SITE_LABEL_MAX), link: ctaLink } }
            : {})
        };
      }),
      bottom: footer.bottom
        ? {
            ...(footer.bottom.text ? { text: clipSiteText(footer.bottom.text, SITE_LABEL_MAX) } : {}),
            links: mapFooterLinks(footer.bottom.links, 'footer-bottom-link', FOOTER_BOTTOM_LINKS_MAX)
          }
        : undefined
    },
    profile: {
      name: clipSiteText(source.name, SITE_LABEL_MAX),
      sameAs: socials.map((social) => social.href).slice(0, PROFILE_SAME_AS_MAX)
    }
  });
}

/**
 * Converts an org's `landingpage` JSON (current or legacy shape) into the starting site: the landing theme becomes the
 * preset, the nav and footer become the shared chrome, and the home page keeps the order every legacy theme composes:
 * hero, courses, links, embed, callout. The hero and course grid use the theme's own components (no variant), so a
 * migrated site renders as it does today. The learning paths section has no equivalent and is skipped. Deterministic.
 */
export function convertLandingPageToSite(
  source: TLandingPageSource,
  copy: TLandingPageConversionCopy = DEFAULT_LANDING_PAGE_CONVERSION_COPY
): TConvertedLandingPage {
  const landing = normalizeLandingPageSettings(source.landingpage);
  const preset = SITE_THEME_PRESETS.find((candidate) => candidate === landing.theme) ?? FALLBACK_THEME_PRESET;
  const builder = createSiteDocumentBuilder('home');

  const sections = [
    buildHeroSection(builder, landing),
    buildCoursesSection(builder, copy),
    buildLinksSection(builder, landing),
    buildEmbedSection(builder, landing),
    buildCalloutSection(builder, landing)
  ].filter((section) => section !== null && ZSiteSection.safeParse(section).success);

  return {
    theme: ZSiteTheme.parse({ preset }),
    chrome: buildChrome(source, landing),
    homeDocument: builder.document(sections)
  };
}

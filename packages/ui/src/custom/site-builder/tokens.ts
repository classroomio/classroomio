import type { OrgLandingPageTheme } from '../org-landing-page/types';

export type SiteBlockTokens = {
  eyebrow: string;
  title: string;
  subtitle: string;
  body: string;
  card: string;
  cardTitle: string;
  cardText: string;
  cardGrid: string;
  iconTile: string;
  chip: string;
  statValue: string;
  statLabel: string;
  quote: string;
  faqItem: string;
  faqQuestion: string;
  faqAnswer: string;
  media: string;
  input: string;
  rule: string;
};

const headingStyle =
  'ui:[font-family:var(--landing-font-heading)] ui:[font-weight:var(--landing-heading-weight)] ui:[letter-spacing:var(--landing-heading-tracking)] ui:[text-transform:var(--landing-heading-case)]';

export const baseSiteBlockTokens: SiteBlockTokens = {
  eyebrow:
    'ui:m-0 ui:text-xs ui:font-medium ui:text-[var(--landing-accent)] ui:[letter-spacing:var(--landing-eyebrow-tracking)] ui:[text-transform:var(--landing-eyebrow-case)]',
  title: 'ui:m-0 ui:leading-[1.1] ui:text-[var(--landing-fg)] ' + headingStyle,
  subtitle: 'ui:m-0 ui:max-w-[62ch] ui:text-base ui:leading-relaxed ui:text-[var(--landing-fg-muted)]',
  body: 'ui:text-sm ui:leading-relaxed ui:text-[var(--landing-fg-muted)]',
  card: 'ui:bg-[var(--landing-card)] ui:border ui:border-[var(--landing-border)] ui:rounded-[var(--landing-radius-card)] ui:shadow-[var(--landing-shadow-card)] ui:p-6',
  cardTitle: 'ui:m-0 ui:text-base ui:text-[var(--landing-fg)] ' + headingStyle,
  cardText: 'ui:m-0 ui:mt-2 ui:text-sm ui:leading-relaxed ui:text-[var(--landing-fg-muted)]',
  cardGrid: 'ui:grid ui:gap-4',
  iconTile:
    'ui:inline-flex ui:size-10 ui:shrink-0 ui:items-center ui:justify-center ui:rounded-[var(--landing-radius-card)] ui:bg-[var(--landing-panel-bg-accent)] ui:text-[var(--landing-accent)]',
  chip: 'ui:inline-flex ui:items-center ui:rounded-[var(--landing-radius-pill)] ui:border ui:border-[var(--landing-border)] ui:bg-[var(--landing-card)] ui:px-3 ui:py-1 ui:text-xs ui:text-[var(--landing-fg-muted)]',
  statValue: 'ui:text-4xl ui:leading-none ui:text-[var(--landing-fg)] ' + headingStyle,
  statLabel: 'ui:mt-2 ui:text-sm ui:text-[var(--landing-fg-muted)]',
  quote: 'ui:m-0 ui:text-base ui:leading-relaxed ui:text-[var(--landing-fg)]',
  faqItem: 'ui:border-b ui:border-[var(--landing-border)]',
  faqQuestion:
    'ui:flex ui:w-full ui:cursor-pointer ui:items-center ui:justify-between ui:gap-4 ui:py-4 ui:text-left ui:text-base ui:font-medium ui:text-[var(--landing-fg)]',
  faqAnswer: 'ui:pb-4 ui:text-sm ui:leading-relaxed ui:text-[var(--landing-fg-muted)]',
  media: 'ui:overflow-hidden ui:rounded-[var(--landing-radius-card)] ui:border ui:border-[var(--landing-border)]',
  input:
    'ui:h-10 ui:w-full ui:rounded-[var(--landing-radius-card)] ui:border ui:border-[var(--landing-border)] ui:bg-[var(--landing-card)] ui:px-3 ui:text-sm ui:text-[var(--landing-fg)] ui:outline-none ui:focus-visible:ring-2 ui:focus-visible:ring-[var(--landing-accent)]/50',
  rule: 'ui:border-t ui:border-[var(--landing-border)]'
};

const monoFont = 'ui:[font-family:var(--landing-mono-family)]';

const themeOverrides: Partial<Record<OrgLandingPageTheme, Partial<SiteBlockTokens>>> = {
  terminal: {
    eyebrow:
      'ui:m-0 ui:text-xs ui:text-[var(--landing-fg-faint)] ui:[letter-spacing:var(--landing-eyebrow-tracking)] ui:[text-transform:var(--landing-eyebrow-case)] ' +
      monoFont,
    card:
      'ui:bg-[var(--landing-card)] ui:border ui:border-[var(--landing-border)] ui:rounded-[var(--landing-radius-card)] ui:p-6 ' +
      monoFont,
    cardTitle: 'ui:m-0 ui:text-sm ui:text-[var(--landing-fg)] ui:font-semibold ' + monoFont,
    chip:
      'ui:inline-flex ui:items-center ui:rounded-[var(--landing-radius-pill)] ui:border ui:border-[var(--landing-border)] ui:bg-[var(--landing-card-soft)] ui:px-3 ui:py-1 ui:text-xs ui:text-[var(--landing-fg-muted)] ' +
      monoFont,
    statValue: 'ui:text-4xl ui:leading-none ui:text-[var(--landing-accent)] ' + monoFont,
    input:
      'ui:h-10 ui:w-full ui:rounded-[var(--landing-radius-card)] ui:border ui:border-[var(--landing-border)] ui:bg-[var(--landing-card-soft)] ui:px-3 ui:text-sm ui:text-[var(--landing-fg)] ui:outline-none ui:focus-visible:ring-2 ui:focus-visible:ring-[var(--landing-accent)]/50 ' +
      monoFont
  },
  editorial: {
    eyebrow:
      'ui:m-0 ui:text-[11px] ui:font-medium ui:text-[var(--landing-fg-muted)] ui:[letter-spacing:var(--landing-eyebrow-tracking)] ui:[text-transform:var(--landing-eyebrow-case)]',
    card: 'ui:border-t ui:border-[var(--landing-fg)] ui:pt-5 ui:pb-6',
    cardTitle: 'ui:m-0 ui:text-xl ui:text-[var(--landing-fg)] ' + headingStyle,
    iconTile: 'ui:inline-flex ui:size-9 ui:shrink-0 ui:items-center ui:justify-center ui:text-[var(--landing-accent)]',
    statValue: 'ui:text-5xl ui:leading-none ui:text-[var(--landing-fg)] ' + headingStyle,
    faqQuestion:
      'ui:flex ui:w-full ui:cursor-pointer ui:items-center ui:justify-between ui:gap-4 ui:py-5 ui:text-left ui:text-xl ui:text-[var(--landing-fg)] ' +
      headingStyle,
    rule: 'ui:border-t ui:border-[var(--landing-fg)]'
  },
  quartz: {
    eyebrow:
      'ui:m-0 ui:text-xs ui:text-[var(--landing-fg-faint)] ui:[letter-spacing:var(--landing-eyebrow-tracking)] ui:[text-transform:var(--landing-eyebrow-case)]',
    card: 'ui:bg-[var(--landing-card)] ui:p-6',
    cardGrid: 'ui:grid ui:gap-px ui:border ui:border-[var(--landing-border)] ui:bg-[var(--landing-border)]',
    iconTile:
      'ui:inline-flex ui:size-9 ui:shrink-0 ui:items-center ui:justify-center ui:border ui:border-[var(--landing-border)] ui:text-[var(--landing-fg)]',
    chip: 'ui:inline-flex ui:items-center ui:rounded-[var(--landing-radius-pill)] ui:border ui:border-[var(--landing-border)] ui:bg-[var(--landing-card)] ui:px-3 ui:py-1 ui:text-xs ui:text-[var(--landing-fg-muted)]',
    media: 'ui:overflow-hidden ui:border ui:border-[var(--landing-border)]'
  },
  tech: {
    eyebrow:
      'ui:m-0 ui:text-xs ui:text-[var(--landing-accent)] ui:[letter-spacing:var(--landing-eyebrow-tracking)] ui:[text-transform:var(--landing-eyebrow-case)] ' +
      monoFont,
    chip:
      'ui:inline-flex ui:items-center ui:border ui:border-[var(--landing-border)] ui:bg-[var(--landing-card)] ui:px-3 ui:py-1 ui:text-xs ui:text-[var(--landing-fg-muted)] ' +
      monoFont
  },
  corporate: {
    card: 'ui:bg-[var(--landing-card)] ui:border ui:border-[var(--landing-border)] ui:border-t-2 ui:border-t-[var(--landing-accent)] ui:rounded-[var(--landing-radius-card)] ui:p-6'
  },
  bold: {
    title: 'ui:m-0 ui:leading-[1.02] ui:text-[var(--landing-fg)] ' + headingStyle
  }
};

/**
 * Class strings the blocks read for a theme: the base map with only the entries the theme changes.
 */
export function siteBlockTokens(theme: OrgLandingPageTheme): SiteBlockTokens {
  return { ...baseSiteBlockTokens, ...(themeOverrides[theme] ?? {}) };
}

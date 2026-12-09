import type { TSiteBreakpoint, TSiteSectionStyle } from '@cio/utils/validation/site';

type Spacing = TSiteSectionStyle['paddingY']['desktop'];

const PADDING: Record<Spacing, string> = {
  none: 'ui:py-0',
  sm: 'ui:py-[calc(var(--sb-section-space)*0.5)]',
  md: 'ui:py-[var(--sb-section-space)]',
  lg: 'ui:py-[calc(var(--sb-section-space)*1.5)]',
  xl: 'ui:py-[calc(var(--sb-section-space)*2)]'
};

const PADDING_TABLET: Record<Spacing, string> = {
  none: 'ui:@max-[1023px]:py-0',
  sm: 'ui:@max-[1023px]:py-[calc(var(--sb-section-space)*0.5)]',
  md: 'ui:@max-[1023px]:py-[var(--sb-section-space)]',
  lg: 'ui:@max-[1023px]:py-[calc(var(--sb-section-space)*1.5)]',
  xl: 'ui:@max-[1023px]:py-[calc(var(--sb-section-space)*2)]'
};

const PADDING_MOBILE: Record<Spacing, string> = {
  none: 'ui:@max-[639px]:py-0',
  sm: 'ui:@max-[639px]:py-[calc(var(--sb-section-space)*0.5)]',
  md: 'ui:@max-[639px]:py-[var(--sb-section-space)]',
  lg: 'ui:@max-[639px]:py-[calc(var(--sb-section-space)*1.5)]',
  xl: 'ui:@max-[639px]:py-[calc(var(--sb-section-space)*2)]'
};

const DARK_TONE = [
  'ui:bg-[var(--landing-dark-bg)] ui:text-[var(--landing-dark-fg)]',
  'ui:[--landing-bg:var(--landing-dark-bg)]',
  'ui:[--landing-fg:var(--landing-dark-fg)]',
  'ui:[--landing-fg-muted:color-mix(in_oklab,var(--landing-dark-fg)_70%,transparent)]',
  'ui:[--landing-fg-faint:color-mix(in_oklab,var(--landing-dark-fg)_50%,transparent)]',
  'ui:[--landing-border:color-mix(in_oklab,var(--landing-dark-fg)_20%,transparent)]',
  'ui:[--landing-card:color-mix(in_oklab,var(--landing-dark-fg)_8%,var(--landing-dark-bg))]',
  'ui:[--landing-card-soft:color-mix(in_oklab,var(--landing-dark-fg)_12%,var(--landing-dark-bg))]',
  'ui:[--landing-bg-section:color-mix(in_oklab,var(--landing-dark-fg)_5%,var(--landing-dark-bg))]',
  'ui:[--landing-button-primary-bg:var(--landing-dark-fg)]',
  'ui:[--landing-button-primary-fg:var(--landing-dark-bg)]',
  'ui:[--landing-button-primary-bg-hover:color-mix(in_oklab,var(--landing-dark-fg)_88%,transparent)]',
  'ui:[--landing-button-secondary-bg:transparent]',
  'ui:[--landing-button-secondary-fg:var(--landing-dark-fg)]',
  'ui:[--landing-button-secondary-border:color-mix(in_oklab,var(--landing-dark-fg)_30%,transparent)]',
  'ui:[--landing-button-secondary-bg-hover:color-mix(in_oklab,var(--landing-dark-fg)_10%,transparent)]'
].join(' ');

const ACCENT_TONE = [
  'ui:bg-[var(--landing-accent)] ui:text-[var(--landing-accent-fg)]',
  'ui:[--landing-bg:var(--landing-accent)]',
  'ui:[--landing-fg:var(--landing-accent-fg)]',
  'ui:[--landing-fg-muted:color-mix(in_oklab,var(--landing-accent-fg)_80%,transparent)]',
  'ui:[--landing-fg-faint:color-mix(in_oklab,var(--landing-accent-fg)_60%,transparent)]',
  'ui:[--landing-border:color-mix(in_oklab,var(--landing-accent-fg)_30%,transparent)]',
  'ui:[--landing-card:color-mix(in_oklab,var(--landing-accent-fg)_12%,var(--landing-accent))]',
  'ui:[--landing-button-primary-bg:var(--landing-accent-fg)]',
  'ui:[--landing-button-primary-fg:var(--landing-accent)]',
  'ui:[--landing-button-primary-bg-hover:color-mix(in_oklab,var(--landing-accent-fg)_88%,transparent)]',
  'ui:[--landing-button-secondary-bg:transparent]',
  'ui:[--landing-button-secondary-fg:var(--landing-accent-fg)]',
  'ui:[--landing-button-secondary-border:color-mix(in_oklab,var(--landing-accent-fg)_40%,transparent)]',
  'ui:[--landing-button-secondary-bg-hover:color-mix(in_oklab,var(--landing-accent-fg)_12%,transparent)]'
].join(' ');

const WIDTH: Record<TSiteSectionStyle['width'], string> = {
  contained: 'ui:mx-auto ui:max-w-[1200px] ui:px-5 ui:@[640px]:px-8',
  wide: 'ui:mx-auto ui:max-w-[1440px] ui:px-5 ui:@[640px]:px-8',
  full: 'ui:w-full'
};

const HIDDEN: Record<TSiteBreakpoint, string> = {
  desktop: 'ui:@min-[1024px]:hidden',
  tablet: 'ui:@min-[640px]:@max-[1023px]:hidden',
  mobile: 'ui:@max-[639px]:hidden'
};

type BackgroundStyle = TSiteSectionStyle['background'];

/**
 * Tone classes for a section background. The dark and accent tones remap the --landing-* variables,
 * so every block inside reads the right colours without knowing the section tone.
 */
export function backgroundClasses(background: BackgroundStyle | undefined): string {
  if (background === 'surface') return 'ui:bg-[var(--landing-bg-section)]';
  if (background === 'accent') return ACCENT_TONE;
  if (background === 'dark') return DARK_TONE;
  if (typeof background === 'object' && background !== null) return DARK_TONE;

  return '';
}

/**
 * Sets `--sb-section-space`, the page's section spacing scaled down on tablet and mobile widths so the spacious
 * densities do not leave screen-high gaps on a phone. Every section padding step is a multiple of it.
 */
export const SECTION_SPACE_CLASS =
  'ui:[--sb-section-space:var(--landing-section-space)] ui:@max-[1023px]:[--sb-section-space:calc(var(--landing-section-space)*0.75)] ui:@max-[639px]:[--sb-section-space:calc(var(--landing-section-space)*0.5)]';

export function paddingClasses(paddingY: TSiteSectionStyle['paddingY'] | undefined): string {
  if (!paddingY) return PADDING.md;

  const classes = [PADDING[paddingY.desktop]];
  if (paddingY.tablet) classes.push(PADDING_TABLET[paddingY.tablet]);
  if (paddingY.mobile) classes.push(PADDING_MOBILE[paddingY.mobile]);

  return classes.join(' ');
}

export function widthClasses(width: TSiteSectionStyle['width'] | undefined): string {
  return WIDTH[width ?? 'contained'];
}

export function hiddenClasses(hidden: Partial<Record<TSiteBreakpoint, boolean | undefined>> | undefined): string {
  if (!hidden) return '';

  return (Object.keys(HIDDEN) as TSiteBreakpoint[])
    .filter((breakpoint) => hidden[breakpoint])
    .map((breakpoint) => HIDDEN[breakpoint])
    .join(' ');
}

function toTracks(layout: string): string {
  return layout
    .split(' ')
    .map((track) => 'minmax(0,' + track + ')')
    .join(' ');
}

/**
 * Per-breakpoint grid templates as CSS custom properties; static container-query classes read them.
 * Tablet inherits desktop and mobile stacks unless the section overrides them.
 */
export function columnLayoutVars(
  layout: { desktop: string; tablet?: string; mobile?: string } | undefined,
  columnCount: number
): string {
  const desktop = layout ? toTracks(layout.desktop) : 'repeat(' + columnCount + ',minmax(0,1fr))';
  const tablet = layout?.tablet ? toTracks(layout.tablet) : desktop;
  const mobile = layout?.mobile ? toTracks(layout.mobile) : 'minmax(0,1fr)';

  return '--sb-cols-d:' + desktop + ';--sb-cols-t:' + tablet + ';--sb-cols-m:' + mobile;
}

export const COLUMN_GRID_CLASS =
  'ui:grid ui:gap-x-10 ui:gap-y-8 ui:[grid-template-columns:var(--sb-cols-d)] ui:@max-[1023px]:[grid-template-columns:var(--sb-cols-t)] ui:@max-[639px]:[grid-template-columns:var(--sb-cols-m)]';

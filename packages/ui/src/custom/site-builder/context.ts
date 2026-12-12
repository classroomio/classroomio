import { getContext, setContext, type Snippet } from 'svelte';
import type { TSiteLink, TSiteTheme } from '@cio/utils/validation/site';

import type {
  CourseItem,
  OrgLandingPageLabels,
  OrgLandingPageTheme,
  CourseLandingPageLabels
} from '../org-landing-page/types';
import { safeHref } from '../org-landing-page/safe-href';
import { SITE_LABEL_DEFAULTS, formatSiteLabel, type SiteLabelKey } from './labels';
import { resolveSiteLinkHref } from './links';
import { resolveSiteBaseTheme } from './theme/site-theme';
import { siteBlockTokens, type SiteBlockTokens } from './tokens';
import type {
  SiteBlockData,
  SiteCourseTemplateData,
  SiteFormBinding,
  SiteLabels,
  SiteLinkResolver,
  SiteRenderData
} from './types';

export type SiteRenderInput = {
  theme: TSiteTheme;
  data?: SiteRenderData;
  labels?: SiteLabels;
  course?: SiteCourseTemplateData;
  siteCourses?: CourseItem[];
  orgName?: string;
  logoUrl?: string;
  form?: SiteFormBinding;
  htmlEmbedSrc?: (blockId: string) => string | undefined;
  disableLinks?: boolean;
  resolveLink?: SiteLinkResolver;
  heroNavigation?: Snippet;
  heroNavigationBlockId?: string;
  editing?: boolean;
};

export interface SiteRenderContext {
  readonly theme: OrgLandingPageTheme;
  /** True when blocks may render the theme's own header, hero and course card as their default variant. */
  readonly themeVariants: boolean;
  readonly tokens: SiteBlockTokens;
  readonly editing: boolean;
  readonly orgName: string;
  readonly logoUrl: string | undefined;
  readonly disableLinks: boolean;
  readonly siteCourses: CourseItem[];
  readonly course: SiteCourseTemplateData | undefined;
  readonly form: SiteFormBinding | undefined;
  readonly landingLabels: OrgLandingPageLabels | undefined;
  readonly courseLabels: CourseLandingPageLabels | undefined;
  readonly heroNavigation: Snippet | undefined;
  readonly heroNavigationBlockId: string | undefined;
  label: (key: SiteLabelKey, count?: number) => string;
  /** The author's text, or in edit mode a localised placeholder when it is empty. */
  text: (value: string | undefined, placeholderKey?: SiteLabelKey) => string;
  href: (link: TSiteLink | undefined) => string | undefined;
  dataFor: (blockId: string) => SiteBlockData;
  htmlEmbedSrc: (blockId: string) => string | undefined;
}

const SITE_RENDER_CONTEXT_KEY = Symbol('siteRenderContext');

/**
 * Builds a context whose members read the latest input on every access, so it stays reactive when created inside a component.
 */
export function createSiteRenderContext(read: () => SiteRenderInput): SiteRenderContext {
  const labelFor = (key: SiteLabelKey, count?: number) => {
    const template = read().labels?.[key] ?? SITE_LABEL_DEFAULTS[key];

    return formatSiteLabel(template, count);
  };

  return {
    get theme() {
      return resolveSiteBaseTheme(read().theme);
    },
    get themeVariants() {
      const theme = read().theme;

      return theme.preset !== 'custom' || theme.base !== undefined;
    },
    get tokens() {
      return siteBlockTokens(resolveSiteBaseTheme(read().theme));
    },
    get editing() {
      return read().editing ?? false;
    },
    get orgName() {
      return read().orgName ?? '';
    },
    get logoUrl() {
      return read().logoUrl;
    },
    get disableLinks() {
      return read().disableLinks ?? false;
    },
    get siteCourses() {
      return read().siteCourses ?? [];
    },
    get course() {
      return read().course;
    },
    get form() {
      return read().form;
    },
    get landingLabels() {
      return read().labels?.landing;
    },
    get courseLabels() {
      return read().labels?.course;
    },
    get heroNavigation() {
      return read().heroNavigation;
    },
    get heroNavigationBlockId() {
      return read().heroNavigationBlockId;
    },
    label: labelFor,
    text(value, placeholderKey) {
      if (value?.trim()) return value;

      return read().editing && placeholderKey ? labelFor(placeholderKey) : '';
    },
    href(link) {
      if (!link) return undefined;

      const resolved = read().resolveLink?.(link) ?? resolveSiteLinkHref(link);

      return resolved === undefined ? undefined : safeHref(resolved);
    },
    dataFor(blockId) {
      return read().data?.[blockId] ?? {};
    },
    htmlEmbedSrc(blockId) {
      return read().htmlEmbedSrc?.(blockId);
    }
  };
}

const FALLBACK_INPUT: SiteRenderInput = { theme: { preset: 'minimal', overrides: {} } };
let fallbackContext: SiteRenderContext | undefined;

export function setSiteRenderContext(context: SiteRenderContext): void {
  setContext(SITE_RENDER_CONTEXT_KEY, context);
}

/**
 * The enclosing site context, or a minimal-theme default so a block can render on its own in isolation.
 */
export function getSiteRenderContext(): SiteRenderContext {
  const context = getContext<SiteRenderContext | undefined>(SITE_RENDER_CONTEXT_KEY);
  if (context) return context;

  fallbackContext ??= createSiteRenderContext(() => FALLBACK_INPUT);

  return fallbackContext;
}

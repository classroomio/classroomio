import type { TSiteImage, TSitePageSeo } from '@cio/utils/validation/site';
import type { SitePageSummary, UpdateSitePageSettingsBody } from '../../../utils/types';
import { normalizeSlugInput, validatePageSlug } from './page-slug';

export const SEO_TITLE_SOFT_LIMIT = 60;
export const SEO_TITLE_HARD_LIMIT = 70;
export const SEO_DESCRIPTION_SOFT_LIMIT = 160;
export const SEO_DESCRIPTION_HARD_LIMIT = 320;
export const PAGE_TITLE_MAX_LENGTH = 120;

export type PageSettingsDraft = {
  title: string;
  slug: string;
  showInNav: boolean;
  access: 'public' | 'learners';
  seoTitle: string;
  seoDescription: string;
  ogImage: TSiteImage | undefined;
  noindex: boolean;
  canonicalUrl: string;
  createRedirect: boolean;
};

export type PageSettingsErrors = Partial<
  Record<'title' | 'slug' | 'seoTitle' | 'seoDescription' | 'canonicalUrl', string>
>;

/**
 * Builds the editable copy of a page's settings from its list summary.
 */
export function toPageSettingsDraft(summary: SitePageSummary): PageSettingsDraft {
  const seo = (summary.seo ?? {}) as TSitePageSeo;

  return {
    title: summary.title,
    slug: summary.slug,
    showInNav: summary.showInNav,
    access: summary.access === 'learners' ? 'learners' : 'public',
    seoTitle: seo.title ?? '',
    seoDescription: seo.description ?? '',
    ogImage: seo.ogImage,
    noindex: seo.noindex ?? false,
    canonicalUrl: seo.canonicalUrl ?? '',
    createRedirect: false
  };
}

export function isPageSettingsDirty(draft: PageSettingsDraft, baseline: PageSettingsDraft): boolean {
  return JSON.stringify(draft) !== JSON.stringify(baseline);
}

/**
 * Whether the draft's slug differs from the saved one, which is when the redirect option applies.
 */
export function isSlugChanged(draft: PageSettingsDraft, baseline: PageSettingsDraft): boolean {
  return normalizeSlugInput(draft.slug) !== baseline.slug;
}

/**
 * Checks a draft before it is saved. Returns a translation key per invalid field. System pages keep their slug, so it is
 * not checked for them; `takenSlugs` are the slugs of the other pages.
 */
export function validatePageSettingsDraft(
  draft: PageSettingsDraft,
  options: { isSystemPage: boolean; takenSlugs: readonly string[] }
): PageSettingsErrors {
  const errors: PageSettingsErrors = {};
  const title = draft.title.trim();

  if (title === '') errors.title = 'site.page_settings.errors.title_required';
  else if (title.length > PAGE_TITLE_MAX_LENGTH) errors.title = 'site.page_settings.errors.title_too_long';

  if (!options.isSystemPage) {
    const slugError = validatePageSlug(normalizeSlugInput(draft.slug), options.takenSlugs);

    if (slugError) errors.slug = `site.page_settings.errors.slug_${slugError}`;
  }

  if (draft.seoTitle.length > SEO_TITLE_HARD_LIMIT) errors.seoTitle = 'site.page_settings.errors.seo_title_too_long';

  if (draft.seoDescription.length > SEO_DESCRIPTION_HARD_LIMIT) {
    errors.seoDescription = 'site.page_settings.errors.seo_description_too_long';
  }

  const canonicalUrl = draft.canonicalUrl.trim();

  if (canonicalUrl !== '' && !/^https:\/\//i.test(canonicalUrl)) {
    errors.canonicalUrl = 'site.page_settings.errors.canonical_https';
  }

  return errors;
}

/**
 * Turns a valid draft into the settings request. Empty SEO fields are omitted so clearing a field removes it, the slug
 * is sent only for custom pages and the redirect flag only when the slug changed.
 */
export function buildPageSettingsBody(
  draft: PageSettingsDraft,
  baseline: PageSettingsDraft,
  isSystemPage: boolean
): UpdateSitePageSettingsBody {
  const seoTitle = draft.seoTitle.trim();
  const seoDescription = draft.seoDescription.trim();
  const canonicalUrl = draft.canonicalUrl.trim();

  const seo: TSitePageSeo = {
    ...(seoTitle ? { title: seoTitle } : {}),
    ...(seoDescription ? { description: seoDescription } : {}),
    ...(draft.ogImage ? { ogImage: draft.ogImage } : {}),
    ...(draft.noindex ? { noindex: true } : {}),
    ...(canonicalUrl ? { canonicalUrl } : {})
  };

  const body: UpdateSitePageSettingsBody = {
    title: draft.title.trim(),
    showInNav: draft.showInNav,
    access: draft.access,
    seo
  };

  if (isSystemPage || !isSlugChanged(draft, baseline)) return body;

  body.slug = normalizeSlugInput(draft.slug);
  body.createRedirect = draft.createRedirect;

  return body;
}

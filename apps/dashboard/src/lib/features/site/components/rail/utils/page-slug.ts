import { isReservedSiteSlug } from '@cio/utils/constants/site';
import { isSitePagePath } from '@cio/utils/validation/site';

export type PageSlugError = 'required' | 'invalid' | 'reserved' | 'duplicate';

/**
 * Turns a page title into a kebab-case URL slug. Returns an empty string when the title has no usable characters.
 */
export function deriveSlugFromTitle(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

/**
 * Cleans what an author types into a slug field: no surrounding spaces, no leading slash, lowercase.
 */
export function normalizeSlugInput(value: string): string {
  return value.trim().replace(/^\/+/, '').toLowerCase();
}

/**
 * Checks a custom page slug against the platform's slug rules and the slugs the site already uses.
 * Returns the first problem found, or null when the slug is usable.
 */
export function validatePageSlug(slug: string, takenSlugs: readonly string[]): PageSlugError | null {
  if (slug.length === 0) return 'required';

  if (!isSitePagePath(slug)) return 'invalid';

  if (isReservedSiteSlug(slug)) return 'reserved';

  if (takenSlugs.includes(slug)) return 'duplicate';

  return null;
}

export function formatPagePath(slug: string): string {
  return `/${slug}`;
}

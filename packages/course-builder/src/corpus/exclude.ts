import type { SourcePage } from '../sources/types';
import type { ExclusionReason } from './types';

const OBSOLETE_LABEL =
  /\b(obsolete|deprecated|legacy|archived|retired|sunset|old version|no longer (?:supported|available))\b/i;
const OBSOLETE_TITLE = [
  /^(?:obsolete|deprecated|legacy|archived|retired)\s*[:\-–—]/i,
  /[([](?:obsolete|deprecated|legacy|archived|retired|sunset|old|old version)[)\]]/i,
  /\bno longer (?:supported|available)\b/i
];
const PLACEHOLDER_TITLE = [
  /^(?:untitled|placeholder|lorem ipsum)\b/i,
  /^copy of\b/i,
  /^\[(?:draft|wip|test)\]/i,
  /^(?:test|draft)(?:\s+(?:page|article|doc|document))?(?:\s*\d+)?$/i
];
const RELEASE = /\b(?:release notes?|changelog|change log|what'?s new|product updates?)\b/i;
/** A title that is a release or version number: "Release 7.3", "Acme Release 12.1.1", "Version 2.4". */
const RELEASE_TITLE = /(?:^|\s)(?:release|version)\s+v?\d+(?:\.\d+)+$/i;
/** A section that holds releases: "Releases", "Release content", "Release history". */
const RELEASE_SECTION = /^releases?(?:\s+(?:content|history|information|notes?|updates?))?$/i;
const LEGAL_OR_COMPANY_TITLE =
  /^(?:privacy(?: (?:policy|notice|statement))?|terms|cookies|cookie (?:policy|notice)|terms (?:of (?:service|use)|and conditions|& conditions)|legal notice|imprint|impressum|data processing (?:agreement|addendum)|datenschutz(?:erkl(?:ä|ae)rung)?|mentions l[ée]gales|aviso legal|careers?|jobs at .+|press releases?|newsroom|investors?(?: relations)?|about us|gdpr (?:policy|statement))$/i;
/** Slugs that only ever name a legal or company page, wherever they sit in a path. */
const LEGAL_OR_COMPANY_SEGMENTS = new Set([
  'privacy-policy',
  'privacy-notice',
  'privacy-statement',
  'terms-of-service',
  'terms-of-use',
  'terms-and-conditions',
  'cookie-policy',
  'cookies-policy',
  'datenschutzerklaerung',
  'mentions-legales',
  'politique-de-confidentialite',
  'aviso-legal',
  'informativa-privacy',
  'careers',
  'newsroom',
  'press-releases',
  'investor-relations',
  'blog'
]);
/**
 * Single words that name a legal page at the top of a site ("/legal", "/de/datenschutz") but a product setting deeper in
 * documentation ("/settings/legal/holds", "/einstellungen/datenschutz/export"): legal only as a path's first segment,
 * after an optional language prefix, or anywhere on the product site.
 */
const LEADING_LEGAL_SEGMENTS = new Set([
  'legal',
  'imprint',
  'impressum',
  'dpa',
  'privacy',
  'datenschutz',
  'privacidad',
  'privacidade',
  'confidentialite',
  'terms',
  'cookies',
  'investors'
]);
const COMMUNITY_SEGMENTS = new Set(['community', 'forum', 'forums', 'discussions']);
const RELEASE_SEGMENTS = ['release-notes', 'release-note', 'changelog', 'whats-new'];
const LANGUAGE_PREFIX = /^[a-z]{2}(?:[-_][a-z0-9]{2,4})?$/i;

/**
 * URL path segments whose pages are never taught on the product site, whatever their title: a reader with a small page
 * budget skips them. Documentation sources follow `exclusionFor`, where some of them count only as a first segment.
 */
export const EXCLUDED_PATH_SEGMENTS: readonly string[] = [
  ...LEGAL_OR_COMPANY_SEGMENTS,
  ...LEADING_LEGAL_SEGMENTS,
  ...COMMUNITY_SEGMENTS,
  ...RELEASE_SEGMENTS
];

/**
 * Scope globs that leave out every URL with one of `segments` as a whole path segment, with or without a trailing
 * path or query string: `/careers`, `/en/careers/engineer`, `/careers?ref=nav`.
 */
export function pathSegmentGlobs(segments: readonly string[]): string[] {
  return segments.flatMap((segment) => [`*/${segment}`, `*/${segment}/*`, `*/${segment}?*`]);
}

function pathSegments(url: string): string[] {
  try {
    return new URL(url).pathname.toLowerCase().split('/').filter(Boolean);
  } catch {
    return [];
  }
}

/** The path's first segment after an optional language prefix: "/de/datenschutz" → "datenschutz". */
function leadingSegment(segments: string[]): string | undefined {
  return segments.length > 1 && LANGUAGE_PREFIX.test(segments[0]) ? segments[1] : segments[0];
}

/** The page's own title without a trailing site name: "Privacy policy | Acme" → "Privacy policy". */
function ownTitle(title: string): string {
  return title.split(/\s+[|–—]\s+|\s+-\s+/)[0].trim();
}

function isLegalPath(segments: string[], productSite: boolean): boolean {
  if (segments.some((segment) => LEGAL_OR_COMPANY_SEGMENTS.has(segment) && !(productSite && segment === 'blog'))) {
    return true;
  }
  if (productSite) return segments.some((segment) => LEADING_LEGAL_SEGMENTS.has(segment));

  const leading = leadingSegment(segments);

  return !!leading && LEADING_LEGAL_SEGMENTS.has(leading);
}

/**
 * Why a page must not be taught, judged from its title, path and the labels the site itself shows. Matches exact
 * phrases and whole URL segments, never single words: "Scheduling jobs", "Payment terms" and "Comments on a work
 * order" are product features on many sites. `productSite` is for the product site's pages: a blog post there was
 * already judged an article by the reader, and a legal word anywhere in its path marks a legal page.
 */
export function exclusionFor(
  page: Pick<SourcePage, 'url' | 'title' | 'path' | 'labels'>,
  options: { productSite?: boolean } = {}
): ExclusionReason | null {
  const title = ownTitle(page.title);
  const segments = pathSegments(page.url);

  if (page.labels.some((label) => OBSOLETE_LABEL.test(label))) return 'obsolete';
  if (OBSOLETE_TITLE.some((pattern) => pattern.test(title))) return 'obsolete';
  if (PLACEHOLDER_TITLE.some((pattern) => pattern.test(title))) return 'placeholder';
  if ([title, ...page.path, ...page.labels].some((text) => RELEASE.test(text))) return 'release-notes';
  if (RELEASE_TITLE.test(title) || page.path.some((section) => RELEASE_SECTION.test(section.trim()))) {
    return 'release-notes';
  }
  if (segments.some((segment) => RELEASE_SEGMENTS.includes(segment))) return 'release-notes';
  if (LEGAL_OR_COMPANY_TITLE.test(title) || isLegalPath(segments, options.productSite ?? false)) {
    return 'legal-or-company';
  }
  if (segments.some((segment) => COMMUNITY_SEGMENTS.has(segment))) return 'community';

  return null;
}

/** Release notes and pricing are kept to tell which name or behaviour is current, but never become lessons. */
export function isReferenceOnly(reason: ExclusionReason | null): boolean {
  return reason === 'release-notes' || reason === 'pricing';
}

import type { SourcePage } from '../sources/types';
import type { ExclusionReason } from './types';

const PRICING_SEGMENTS = new Set([
  'pricing',
  'prices',
  'price',
  'plans',
  'plans-and-pricing',
  'tarifs',
  'tarif',
  'preise',
  'preis',
  'precios',
  'prezzi'
]);
const PRICING_TITLE =
  /^(?:pricing|prices?|plans?(?: (?:and|&) pricing)?|compare plans|tarifs?|preise|precios|prezzi)$/iu;
const CONTACT_SEGMENTS = new Set([
  'contact',
  'contact-us',
  'contactez-nous',
  'kontakt',
  'contacto',
  'contatti',
  'book-a-demo',
  'request-a-demo',
  'request-demo',
  'demo-request'
]);
const CONTACT_TITLE = /^(?:contact(?: us)?|get in touch|book a demo|request a demo|kontakt|contacto|contatti)$/iu;
const COOKIE_TITLE = /^(?:cookies?(?: settings| preferences)?|manage cookies)$/iu;

function segmentsOf(url: string): string[] {
  try {
    return new URL(url).pathname
      .toLowerCase()
      .split('/')
      .filter(Boolean)
      .map((segment) => segment.replace(/\.\w+$/, ''));
  } catch {
    return [];
  }
}

function ownTitle(title: string): string {
  return title.split(/\s+[|–—]\s+|\s+-\s+/)[0].trim();
}

/**
 * Why a page of the product site must not be taught, beyond the rules every page follows: pricing is reference only,
 * because figures change and do not belong in a course; contact, demo-request and cookie pages teach nothing.
 */
export function productSiteExclusionFor(page: Pick<SourcePage, 'url' | 'title'>): ExclusionReason | null {
  const title = ownTitle(page.title);
  const segments = segmentsOf(page.url);

  if (PRICING_TITLE.test(title) || segments.some((segment) => PRICING_SEGMENTS.has(segment))) return 'pricing';
  const leaf = segments.length ? segments[segments.length - 1] : undefined;
  if (
    CONTACT_TITLE.test(title) ||
    COOKIE_TITLE.test(title) ||
    (leaf !== undefined && CONTACT_SEGMENTS.has(leaf))
  ) {
    return 'legal-or-company';
  }

  return null;
}

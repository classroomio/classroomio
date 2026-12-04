import { brandSlug } from '../discover/brand';

export const RELEVANCE_SAMPLE_SIZE = 5;

const REQUIRED_MENTIONS = 3;
const MIN_NEEDLE_LENGTH = 3;

export class OffBrandSourceError extends Error {
  constructor(readonly url: string) {
    super(`Pages of ${url} do not mention the organisation`);
    this.name = 'OffBrandSourceError';
  }
}

function squash(text: string): string {
  return text.replace(/[^a-z0-9]/g, '');
}

const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g;

/**
 * Whether a lower-cased page text names the domain as a whole name: written out (`hp.com`), without punctuation
 * (`hpcom`), or with a space for a dot. A letter or digit on either side makes it another word, so `phpcomposer` never
 * names `hp.com`.
 */
function namesDomain(text: string, domain: string): boolean {
  const name = domain
    .split('.')
    .filter(Boolean)
    .map((label) => label.replace(REGEX_SPECIAL, '\\$&'))
    .join('\\.?');

  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${name}(?:[^\\p{L}\\p{N}]|$)`, 'u').test(text);
}

/**
 * Whether a lower-cased page text names the needle. A short needle (`hp`) counts only as a whole word, or through its
 * full domain, so it never matches inside other words.
 */
function mentions(haystack: string, needle: string, domain: string): boolean {
  const squashed = squash(haystack);
  if (needle.length < MIN_NEEDLE_LENGTH) {
    const words = haystack.split(/[^\p{L}\p{N}]+/u);

    return words.includes(needle) || (!!domain && namesDomain(haystack, domain));
  }

  const squashedNeedle = squash(needle);

  return haystack.includes(needle) || (!!squashedNeedle && squashed.includes(squashedNeedle));
}

/** Whether enough sampled pages of a source on another domain talk about the organisation in their main content. */
export function isRelevant(samples: string[], brandDomain: string, productNames: string[]): boolean {
  const brand = brandSlug(brandDomain);
  const needles = [brand, ...productNames.map((name) => name.toLowerCase().trim())].filter(Boolean);
  const domain = brandDomain.toLowerCase();
  const sampled = samples.slice(0, RELEVANCE_SAMPLE_SIZE);
  const mentioned = sampled.filter((text) => {
    const haystack = text.toLowerCase();

    return needles.some((needle) => mentions(haystack, needle, needle === brand ? domain : ''));
  }).length;

  return mentioned >= Math.min(REQUIRED_MENTIONS, sampled.length);
}

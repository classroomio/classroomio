import { getDomain, getDomainWithoutSuffix } from 'tldts';

export type HostOwnership = 'own' | 'foreign';

const MIN_BRAND_LENGTH = 3;

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const PRIVATE_SUFFIXES = { allowPrivateDomains: true };

export function registrableDomain(host: string): string {
  return getDomain(host, PRIVATE_SUFFIXES) ?? host.toLowerCase();
}

function brandLabel(domain: string): string {
  return (getDomainWithoutSuffix(domain, PRIVATE_SUFFIXES) ?? domain).toLowerCase();
}

/** The brand's name as it appears in its domain, e.g. `acme` for `acme.cloud`. */
export function brandSlug(domain: string): string {
  return normalize(brandLabel(domain));
}

export function hostOwnership(host: string, brandDomain: string): HostOwnership {
  return registrableDomain(host) === brandDomain ? 'own' : 'foreign';
}

/** Whether HTML mentions the brand anywhere, markup included. Query strings never count: pass the body only. */
export function mentionsBrand(html: string, brandDomain: string): boolean {
  const slug = brandSlug(brandDomain);
  if (slug.length < MIN_BRAND_LENGTH) return normalize(html).includes(normalize(brandDomain));

  const lower = html.toLowerCase();

  return lower.includes(slug) || lower.includes(brandLabel(brandDomain));
}

/** Whether a host name carries the brand: a whole label for a short brand, a label containing a longer slug. */
export function hostCarriesBrand(hostname: string, brandDomain: string): boolean {
  if (hostOwnership(hostname, brandDomain) === 'own') return true;

  const slug = brandSlug(brandDomain);
  const labels = hostname
    .toLowerCase()
    .split(/[._\\/-]/)
    .filter(Boolean);
  if (slug.length < MIN_BRAND_LENGTH) return labels.some((label) => label === slug);

  return labels.some((label) => label.includes(slug));
}

/**
 * Whether a URL itself names the brand: a host label or a path segment carrying the slug. The query string and the
 * fragment never count, so a referral parameter cannot pass for brand evidence.
 */
export function urlNamesBrand(url: string, brandDomain: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  const slug = brandSlug(brandDomain);
  const segments = [
    ...parsed.hostname.toLowerCase().split(/[._\\/-]/),
    ...parsed.pathname.toLowerCase().split(/[._\\/-]/)
  ].filter(Boolean);
  if (slug.length < MIN_BRAND_LENGTH) {
    return (
      segments.some((segment) => segment === slug) || segments.some((segment) => segment === normalize(brandDomain))
    );
  }

  return segments.some((segment) => segment.includes(slug));
}

/** Whether a name is the brand's: a long slug anywhere in it, a short one only as a whole word or with its domain. */
function namesBrand(name: string, brandDomain: string): boolean {
  const slug = brandSlug(brandDomain);
  if (slug.length >= MIN_BRAND_LENGTH) return normalize(name).includes(slug);

  const words = name.toLowerCase().split(/[^a-z0-9]+/);
  const dotted = name
    .toLowerCase()
    .split(/[^a-z0-9.]+/)
    .filter(Boolean);

  return words.includes(slug) || dotted.includes(brandDomain.toLowerCase());
}

/**
 * Whether a page names itself after the brand in its title, site name or application name. A site hosted on the
 * brand's domain for someone else (a customer's space on a multi-tenant product) names itself after its owner.
 */
export function identifiesAsBrand(html: string, brandDomain: string): boolean {
  const head = html.slice(0, 200_000);
  const names = [
    head.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1],
    head.match(/<meta[^>]+property=["']og:site_name["'][^>]*content=["']([^"']*)/i)?.[1],
    head.match(/<meta[^>]+content=["']([^"']*)["'][^>]*property=["']og:site_name["']/i)?.[1],
    head.match(/<meta[^>]+name=["']application-name["'][^>]*content=["']([^"']*)/i)?.[1],
    head.match(/<meta[^>]+content=["']([^"']*)["'][^>]*name=["']application-name["']/i)?.[1]
  ];

  return names.some((name) => name !== undefined && namesBrand(name, brandDomain));
}

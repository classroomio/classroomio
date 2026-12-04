import { blockedSubdomain } from '@cio/utils/constants';

const MIN_SITENAME_LENGTH = 5;
const FALLBACK_SUFFIX = 'academy';

/** Suggests a subdomain for an organization name, suffixed when the name alone is too short or reserved. */
export function generateSitename(orgName: string): string {
  const slug = orgName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63)
    .replace(/-+$/, '');

  const suggestion = slug.length >= MIN_SITENAME_LENGTH ? slug : `${slug}-${FALLBACK_SUFFIX}`.replace(/^-+/, '');

  return blockedSubdomain.includes(suggestion) ? `${suggestion}-${FALLBACK_SUFFIX}` : suggestion;
}

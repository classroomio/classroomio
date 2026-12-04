const MIN_SITENAME_LENGTH = 5;

/** Suggests a subdomain for an organization name, suffixed when the name alone is too short. */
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

  if (slug.length >= MIN_SITENAME_LENGTH) return slug;

  return `${slug}-academy`.replace(/^-+/, '');
}

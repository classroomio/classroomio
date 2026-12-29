import type { TKbSiteSettings } from '@cio/utils/validation/kb';
import { getKbSiteBasePath, getKbSiteSpacePath } from './kb-site-utils';

export type KbHelpSiteSource = {
  settings: Pick<TKbSiteSettings, 'address'>;
  spaces: { id: string; name: string; slug: string; icon: string | null; sortOrder: number }[];
  pages: { spaceId: string | null }[];
};

export type KbHelpSiteEntrySpace = {
  id: string;
  name: string;
  icon: string | null;
  pageCount: number;
  href: string;
};

export type KbHelpSiteEntry =
  | { kind: 'space'; label: string; icon: string | null; href: string }
  | { kind: 'site'; label: string; href: string; spaces: KbHelpSiteEntrySpace[] };

/**
 * How the learner app links to the help site. One readable space with published pages is named after the space;
 * several are listed under the help site's name; none means no entry. `toUrl` turns a site path into a link.
 * A space opens its own page on the help site; the site entry opens the help site home.
 */
export function resolveKbHelpSiteEntry(
  site: KbHelpSiteSource | null,
  siteLabel: string,
  toUrl: (pathname: string) => string
): KbHelpSiteEntry | null {
  if (!site) return null;

  const pageCounts = new Map<string, number>();
  for (const page of site.pages) {
    if (!page.spaceId) continue;

    pageCounts.set(page.spaceId, (pageCounts.get(page.spaceId) ?? 0) + 1);
  }

  const basePath = getKbSiteBasePath(site.settings);
  const href = toUrl(basePath);
  const spaces = site.spaces
    .filter((space) => (pageCounts.get(space.id) ?? 0) > 0)
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((space) => {
      const pageCount = pageCounts.get(space.id) ?? 0;
      const spaceHref = toUrl(getKbSiteSpacePath(basePath, space.slug));

      return { id: space.id, name: space.name, icon: space.icon, pageCount, href: spaceHref };
    });

  if (spaces.length === 0) return null;

  if (spaces.length === 1) {
    const [space] = spaces;

    return { kind: 'space', label: space.name, icon: space.icon, href: space.href };
  }

  const label = site.settings.address.name ?? siteLabel;

  return { kind: 'site', label, href, spaces };
}

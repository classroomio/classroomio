import type { TKbSiteSettings } from '@cio/utils/validation/kb';
import { getKbSiteBasePath } from './kb-site-utils';

export const KB_SITE_SPACE_PARAM = 'space';

export type KbHelpSiteSource = {
  settings: Pick<TKbSiteSettings, 'address'>;
  spaces: { id: string; name: string; icon: string | null; sortOrder: number }[];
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

/** The help site address of one space's section: the home page filtered to that space's topics. */
export function getKbSiteSpacePath(settings: Pick<TKbSiteSettings, 'address'>, spaceId: string): string {
  return `${getKbSiteBasePath(settings)}?${KB_SITE_SPACE_PARAM}=${encodeURIComponent(spaceId)}`;
}

/**
 * How the learner app links to the help site. One readable space with published pages is named after the space;
 * several are listed under the help site's name; none means no entry. `toUrl` turns a site path into a link.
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

  const spaces = site.spaces
    .filter((space) => (pageCounts.get(space.id) ?? 0) > 0)
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((space) => {
      const pageCount = pageCounts.get(space.id) ?? 0;
      const href = toUrl(getKbSiteSpacePath(site.settings, space.id));

      return { id: space.id, name: space.name, icon: space.icon, pageCount, href };
    });

  if (spaces.length === 0) return null;

  if (spaces.length === 1) {
    const [space] = spaces;

    return { kind: 'space', label: space.name, icon: space.icon, href: space.href };
  }

  const label = site.settings.address.name ?? siteLabel;
  const href = toUrl(getKbSiteBasePath(site.settings));

  return { kind: 'site', label, href, spaces };
}

/** The pages of one space, or every page when no space is chosen or the space is not on the site. */
export function filterKbSitePagesBySpace<TPage extends { spaceId?: string | null }>(
  pages: TPage[],
  spaceId: string | null
): TPage[] {
  if (!spaceId) return pages;

  return pages.filter((page) => page.spaceId === spaceId);
}

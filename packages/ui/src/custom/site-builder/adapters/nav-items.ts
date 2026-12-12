import type { TSiteHeader, TSiteLink, TSiteNavItem } from '@cio/utils/validation/site';

import type { NavItem } from '../../org-landing-page/types';

type ResolveHref = (link: TSiteLink | undefined) => string | undefined;

function firstLink(item: TSiteNavItem): TSiteLink | undefined {
  if (item.kind === 'link') return item.link;
  if (item.kind === 'dropdown') return item.link ?? item.children[0]?.link;

  return item.columns[0]?.link ?? item.columns[0]?.items[0]?.link;
}

/**
 * Flattens the header into the plain link list the themes' navs take. A dropdown or mega-menu becomes one link
 * to its own target or its first entry; the generic header renders the full structure.
 */
export function toThemeNavItems(header: TSiteHeader, resolveHref: ResolveHref): NavItem[] {
  const items: NavItem[] = [];

  for (const item of header.items) {
    const href = resolveHref(firstLink(item));
    if (href) items.push({ label: item.label, href });
  }

  const secondaryHref = resolveHref(header.secondaryLink?.link);
  if (header.secondaryLink && secondaryHref) items.push({ label: header.secondaryLink.label, href: secondaryHref });

  return items;
}

/**
 * Whether the header needs the generic header: any dropdown or mega-menu the themes' navs cannot draw.
 */
export function headerNeedsGenericNav(header: TSiteHeader): boolean {
  return header.items.some((item) => item.kind !== 'link');
}

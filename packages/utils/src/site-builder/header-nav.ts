import { SITE_HEADER_ITEMS_MAX, type TSiteChrome, type TSiteLink, type TSiteNavItem } from '../validation/site';
import { SITE_LABEL_MAX, clipSiteText } from './builders';

type TNavPage = { slug: string; title: string };

function isPageLink(link: TSiteLink | undefined, slug: string): boolean {
  return link?.kind === 'page' && link.value === slug;
}

function navItemLinks(item: TSiteNavItem): (TSiteLink | undefined)[] {
  if (item.kind === 'link') return [item.link];

  if (item.kind === 'dropdown') return [item.link, ...item.children.map((child) => child.link)];

  return [
    item.promo?.button?.link,
    ...item.columns.flatMap((column) => [column.link, column.more?.link, ...column.items.map((entry) => entry.link)])
  ];
}

/**
 * Whether any header item, dropdown child or mega-menu entry already links to the page.
 */
export function headerLinksToPage(chrome: TSiteChrome, slug: string): boolean {
  return chrome.header.items.some((item) => navItemLinks(item).some((link) => isPageLink(link, slug)));
}

/**
 * Keeps the header in step with a page's "show in navigation" flag. Showing adds a top-level link at the end unless the
 * header already links to the page somewhere or is full; hiding removes the top-level links to it and leaves dropdown
 * and mega-menu entries the author placed by hand. Returns the same chrome when nothing changes.
 */
export function syncHeaderPageLink(
  chrome: TSiteChrome,
  page: TNavPage,
  show: boolean,
  createId: () => string
): TSiteChrome {
  const items = chrome.header.items;

  if (!show) {
    const kept = items.filter((item) => !(item.kind === 'link' && isPageLink(item.link, page.slug)));

    return kept.length === items.length ? chrome : { ...chrome, header: { ...chrome.header, items: kept } };
  }

  if (headerLinksToPage(chrome, page.slug) || items.length >= SITE_HEADER_ITEMS_MAX) return chrome;

  const link: TSiteNavItem = {
    id: createId(),
    kind: 'link',
    label: clipSiteText(page.title, SITE_LABEL_MAX) || page.slug,
    link: { kind: 'page', value: page.slug }
  };

  return { ...chrome, header: { ...chrome.header, items: [...items, link] } };
}

/**
 * Removes top-level header links to pages that no longer exist, for example after a starter kit replaced the pages.
 */
export function pruneHeaderPageLinks(chrome: TSiteChrome, existingSlugs: ReadonlySet<string>): TSiteChrome {
  const items = chrome.header.items;
  const kept = items.filter(
    (item) => !(item.kind === 'link' && item.link.kind === 'page' && !existingSlugs.has(item.link.value))
  );

  return kept.length === items.length ? chrome : { ...chrome, header: { ...chrome.header, items: kept } };
}

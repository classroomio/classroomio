import { describe, expect, it } from 'vitest';

import { headerLinksToPage, pruneHeaderPageLinks, syncHeaderPageLink } from '../src/site-builder';
import { SITE_HEADER_ITEMS_MAX, ZSiteChrome, type TSiteNavItem } from '../src/validation/site';

let sequence = 0;
const createId = () => 'nav' + ++sequence;

function chromeWith(items: TSiteNavItem[]) {
  return ZSiteChrome.parse({ header: { items } });
}

const pageLink = (id: string, slug: string): TSiteNavItem => ({
  id,
  kind: 'link',
  label: slug,
  link: { kind: 'page', value: slug }
});

describe('syncHeaderPageLink', () => {
  it('appends a top-level link when a page is shown in navigation', () => {
    const chrome = syncHeaderPageLink(
      chromeWith([pageLink('a', 'courses')]),
      { slug: 'about', title: 'About us' },
      true,
      createId
    );

    expect(chrome.header.items.map((item) => item.label)).toEqual(['courses', 'About us']);
    expect(chrome.header.items[1]).toMatchObject({ kind: 'link', link: { kind: 'page', value: 'about' } });
  });

  it('leaves the header alone when a dropdown or mega menu already links to the page', () => {
    const dropdown: TSiteNavItem = {
      id: 'd',
      kind: 'dropdown',
      label: 'More',
      children: [{ id: 'c', label: 'About', link: { kind: 'page', value: 'about' } }]
    };
    const chrome = chromeWith([dropdown]);

    expect(headerLinksToPage(chrome, 'about')).toBe(true);
    expect(syncHeaderPageLink(chrome, { slug: 'about', title: 'About' }, true, createId)).toBe(chrome);
  });

  it('does not grow a full header', () => {
    const items = Array.from({ length: SITE_HEADER_ITEMS_MAX }, (_, index) => pageLink('p' + index, 'page-' + index));
    const chrome = chromeWith(items);

    expect(syncHeaderPageLink(chrome, { slug: 'about', title: 'About' }, true, createId)).toBe(chrome);
  });

  it('removes only top-level links when a page is hidden', () => {
    const dropdown: TSiteNavItem = {
      id: 'd',
      kind: 'dropdown',
      label: 'More',
      children: [{ id: 'c', label: 'About', link: { kind: 'page', value: 'about' } }]
    };
    const chrome = syncHeaderPageLink(
      chromeWith([pageLink('a', 'about'), dropdown]),
      { slug: 'about', title: 'About' },
      false,
      createId
    );

    expect(chrome.header.items.map((item) => item.id)).toEqual(['d']);
  });
});

describe('pruneHeaderPageLinks', () => {
  it('drops top-level links to pages that no longer exist', () => {
    const chrome = pruneHeaderPageLinks(
      chromeWith([pageLink('a', 'courses'), pageLink('b', 'old-page')]),
      new Set(['courses'])
    );

    expect(chrome.header.items.map((item) => item.id)).toEqual(['a']);
  });
});

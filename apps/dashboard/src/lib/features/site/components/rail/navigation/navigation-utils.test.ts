import { describe, expect, it } from 'vitest';
import { ZSiteChrome, type TSiteNavItem } from '@cio/utils/validation/site';
import {
  collectChromeIssues,
  convertNavItemKind,
  createEmptyLink,
  createNavLinkItem,
  emptyToUndefined,
  findChromeIssue,
  moveListItem,
  removeListItem,
  replaceListItem
} from './navigation-utils';

const linkItem: TSiteNavItem = {
  id: 'item1',
  kind: 'link',
  label: 'Courses',
  link: { kind: 'page', value: 'courses' }
};

const dropdownItem: TSiteNavItem = {
  id: 'item2',
  kind: 'dropdown',
  label: 'Learn',
  children: [
    { id: 'a', label: 'Guides', link: { kind: 'page', value: 'guides' } },
    { id: 'b', label: 'Blog', link: { kind: 'page', value: 'blog' } }
  ]
};

const megaItem: TSiteNavItem = {
  id: 'item3',
  kind: 'mega',
  label: 'Explore',
  columns: [
    {
      id: 'c1',
      heading: 'Topics',
      link: { kind: 'page', value: 'topics' },
      items: [{ id: 'e1', label: 'Design', link: { kind: 'course', value: 'design' } }]
    },
    { id: 'c2', heading: 'More', items: [{ id: 'e2', label: 'Code', link: { kind: 'course', value: 'code' } }] }
  ]
};

describe('convertNavItemKind', () => {
  it('returns the same item for the same kind', () => {
    expect(convertNavItemKind(linkItem, 'link')).toBe(linkItem);
  });

  it('link to dropdown keeps the link as the first child', () => {
    const converted = convertNavItemKind(linkItem, 'dropdown');

    expect(converted).toMatchObject({ id: 'item1', kind: 'dropdown', label: 'Courses' });
    expect(converted.kind === 'dropdown' && converted.children).toHaveLength(1);
    expect(converted.kind === 'dropdown' && converted.children[0].link).toEqual(
      linkItem.kind === 'link' && linkItem.link
    );
  });

  it('link to mega becomes one column holding the link', () => {
    const converted = convertNavItemKind(linkItem, 'mega');

    expect(converted.kind === 'mega' && converted.columns).toHaveLength(1);
    expect(converted.kind === 'mega' && converted.columns[0].items[0].label).toBe('Courses');
  });

  it('dropdown to link takes the first child link', () => {
    expect(convertNavItemKind(dropdownItem, 'link')).toMatchObject({
      kind: 'link',
      link: { kind: 'page', value: 'guides' }
    });
  });

  it('dropdown to mega keeps every child as an entry', () => {
    const converted = convertNavItemKind(dropdownItem, 'mega');

    expect(converted.kind === 'mega' && converted.columns[0].items.map((entry) => entry.label)).toEqual([
      'Guides',
      'Blog'
    ]);
  });

  it('mega to dropdown flattens entries across columns and keeps the first column link', () => {
    const converted = convertNavItemKind(megaItem, 'dropdown');

    expect(converted.kind === 'dropdown' && converted.children.map((entry) => entry.label)).toEqual(['Design', 'Code']);
    expect(converted.kind === 'dropdown' && converted.link).toEqual({ kind: 'page', value: 'topics' });
  });

  it('mega to link prefers the first entry link', () => {
    expect(convertNavItemKind(megaItem, 'link')).toMatchObject({
      kind: 'link',
      link: { kind: 'course', value: 'design' }
    });
  });

  it('caps converted lists at the schema limits', () => {
    const manyChildren: TSiteNavItem = {
      id: 'x',
      kind: 'dropdown',
      label: 'Many',
      children: Array.from({ length: 12 }, (_, index) => ({
        id: 'child' + index,
        label: 'Child ' + index,
        link: createEmptyLink()
      }))
    };
    const converted = convertNavItemKind(manyChildren, 'mega');

    expect(converted.kind === 'mega' && converted.columns[0].items).toHaveLength(8);
  });
});

describe('list helpers', () => {
  it('moves, replaces and removes without mutating', () => {
    const list = ['a', 'b', 'c'];

    expect(moveListItem(list, 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveListItem(list, 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveListItem(list, 1, 9)).toEqual(['a', 'c', 'b']);
    expect(moveListItem(list, 5, 0)).toEqual(['a', 'b', 'c']);
    expect(replaceListItem(list, 1, 'z')).toEqual(['a', 'z', 'c']);
    expect(removeListItem(list, 1)).toEqual(['a', 'c']);
    expect(list).toEqual(['a', 'b', 'c']);
  });

  it('turns empty strings into undefined', () => {
    expect(emptyToUndefined('')).toBeUndefined();
    expect(emptyToUndefined('x')).toBe('x');
  });
});

describe('collectChromeIssues', () => {
  const validChrome = ZSiteChrome.parse({});

  it('is empty for a valid chrome', () => {
    expect(collectChromeIssues(validChrome)).toEqual({});
  });

  it('flags an empty menu label as required', () => {
    const chrome = {
      ...validChrome,
      header: { ...validChrome.header, items: [{ ...createNavLinkItem(''), id: 'x' }] }
    };
    const issues = collectChromeIssues(chrome);

    expect(findChromeIssue(issues, 'header.items.0.label')).toBe('required');
  });

  it('finds a link issue from the link path', () => {
    const chrome = {
      ...validChrome,
      header: {
        ...validChrome.header,
        items: [{ id: 'x', kind: 'link', label: 'Home', link: { kind: 'url', value: 'nope' } }]
      }
    };

    expect(findChromeIssue(collectChromeIssues(chrome), 'header.items.0.link')).toBe('invalid');
  });

  it('flags an empty dropdown as needing items', () => {
    const chrome = {
      ...validChrome,
      header: { ...validChrome.header, items: [{ id: 'x', kind: 'dropdown', label: 'Menu', children: [] }] }
    };

    expect(findChromeIssue(collectChromeIssues(chrome), 'header.items.0.children')).toBe('min_items');
  });

  it('flags social urls without https and bad emails', () => {
    const chrome = {
      ...validChrome,
      footer: {
        ...validChrome.footer,
        brand: { ...validChrome.footer.brand, socials: [{ platform: 'x', href: 'http://x.com/me' }] }
      },
      profile: { ...validChrome.profile, email: 'not-an-email' }
    };
    const issues = collectChromeIssues(chrome);

    expect(findChromeIssue(issues, 'footer.brand.socials.0.href')).toBe('https');
    expect(findChromeIssue(issues, 'profile.email')).toBe('email');
  });

  it('flags an enabled floating contact without a link', () => {
    const chrome = { ...validChrome, floatingContact: { enabled: true, channel: 'whatsapp' } };

    expect(findChromeIssue(collectChromeIssues(chrome), 'floatingContact.link')).toBe('required');
  });

  it('does not throw for garbage input', () => {
    expect(() => collectChromeIssues(null)).not.toThrow();
  });
});

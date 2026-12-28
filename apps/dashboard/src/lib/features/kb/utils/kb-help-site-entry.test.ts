import { describe, expect, it } from 'vitest';
import {
  filterKbSitePagesBySpace,
  getKbSiteSpacePath,
  resolveKbHelpSiteEntry,
  type KbHelpSiteSource
} from './kb-help-site-entry';

const toUrl = (pathname: string) => `https://udemy-test.example.com${pathname}`;

const helpCenter = { id: 'help', name: 'Help center', icon: '🌐', sortOrder: 1 };
const handbook = { id: 'handbook', name: 'Student handbook', icon: '🎓', sortOrder: 2 };
const empty = { id: 'empty', name: 'Empty', icon: null, sortOrder: 0 };

function makeSite(
  spaces: KbHelpSiteSource['spaces'],
  pages: KbHelpSiteSource['pages'],
  name: string | null = null
): KbHelpSiteSource {
  return { settings: { address: { path: 'help', name } }, spaces, pages };
}

describe('resolveKbHelpSiteEntry', () => {
  it('shows nothing when the help site is missing', () => {
    expect(resolveKbHelpSiteEntry(null, 'Help center', toUrl)).toBeNull();
  });

  it('shows nothing when no readable space has published pages', () => {
    const site = makeSite([empty], [{ spaceId: null }]);

    expect(resolveKbHelpSiteEntry(site, 'Help center', toUrl)).toBeNull();
  });

  it('names the entry after the only space with pages and links to its section', () => {
    const site = makeSite([empty, handbook], [{ spaceId: 'handbook' }, { spaceId: 'handbook' }], 'Academy Help');

    expect(resolveKbHelpSiteEntry(site, 'Help center', toUrl)).toEqual({
      kind: 'space',
      label: 'Student handbook',
      icon: '🎓',
      href: 'https://udemy-test.example.com/help?space=handbook'
    });
  });

  it('lists several spaces in sort order under the help site name', () => {
    const site = makeSite(
      [handbook, helpCenter, empty],
      [{ spaceId: 'handbook' }, { spaceId: 'help' }, { spaceId: 'help' }],
      'Udemy Test Help Center'
    );

    expect(resolveKbHelpSiteEntry(site, 'Help center', toUrl)).toEqual({
      kind: 'site',
      label: 'Udemy Test Help Center',
      href: 'https://udemy-test.example.com/help',
      spaces: [
        {
          id: 'help',
          name: 'Help center',
          icon: '🌐',
          pageCount: 2,
          href: 'https://udemy-test.example.com/help?space=help'
        },
        {
          id: 'handbook',
          name: 'Student handbook',
          icon: '🎓',
          pageCount: 1,
          href: 'https://udemy-test.example.com/help?space=handbook'
        }
      ]
    });
  });

  it('falls back to the default help site label when the site has no name', () => {
    const site = makeSite([helpCenter, handbook], [{ spaceId: 'handbook' }, { spaceId: 'help' }]);

    expect(resolveKbHelpSiteEntry(site, 'Help center', toUrl)?.label).toBe('Help center');
  });
});

describe('getKbSiteSpacePath', () => {
  it('encodes the space id into the help site home', () => {
    expect(getKbSiteSpacePath({ address: { path: 'docs', name: null } }, 'a b')).toBe('/docs?space=a%20b');
  });
});

describe('filterKbSitePagesBySpace', () => {
  const pages = [
    { id: '1', spaceId: 'help' },
    { id: '2', spaceId: 'handbook' },
    { id: '3', spaceId: null }
  ];

  it('keeps every page without a space filter', () => {
    expect(filterKbSitePagesBySpace(pages, null)).toEqual(pages);
  });

  it('keeps only the chosen space', () => {
    expect(filterKbSitePagesBySpace(pages, 'handbook').map((page) => page.id)).toEqual(['2']);
  });
});

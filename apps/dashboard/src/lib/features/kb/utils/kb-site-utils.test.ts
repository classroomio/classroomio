import { describe, expect, it } from 'vitest';
import { DEFAULT_KB_SITE_SETTINGS } from '@cio/utils/validation/kb';
import {
  buildKbSiteIndex,
  buildKbSiteThemeStyle,
  countKbSiteDescendants,
  flattenKbSiteIndex,
  getKbSitePath,
  getKbSiteSiblings,
  resolveKbSiteBreadcrumbLayout,
  splitKbSearchSnippet,
  suggestKbSitePages,
  getKbSiteTopicColor,
  getKbSiteSummary,
  getKbSiteBasePath,
  getKbSiteMemberAccess,
  getKbSiteStarterPages,
  prepareKbSiteArticle,
  flattenKbSiteRoots,
  getKbSiteNavigationRoots,
  getKbSiteResultContext,
  getKbSiteSpacePath,
  listKbSiteSpaceSections,
  type KbSitePageItem
} from './kb-site-utils';

function makePage(id: string, parentId: string | null, sortOrder = 0, title = id): KbSitePageItem {
  return { id, parentId, title, slug: id, sortOrder, icon: null, excerpt: '' };
}

const pages = [
  makePage('billing', null, 2),
  makePage('start', null, 1),
  makePage('refunds', 'billing', 1),
  makePage('payments', 'billing', 0),
  makePage('eu', 'refunds', 0),
  makePage('orphan', 'private-parent', 3)
];

describe('buildKbSiteIndex', () => {
  it('sorts roots and treats pages with a missing parent as roots', () => {
    const index = buildKbSiteIndex(pages);

    expect(index.roots.map((node) => node.id)).toEqual(['start', 'billing', 'orphan']);
    expect(index.byId.get('billing')!.children.map((node) => node.id)).toEqual(['payments', 'refunds']);
  });

  it('walks paths, siblings and descendants', () => {
    const index = buildKbSiteIndex(pages);

    expect(getKbSitePath(index, 'eu').map((node) => node.id)).toEqual(['billing', 'refunds', 'eu']);
    expect(getKbSiteSiblings(index, 'refunds').map((node) => node.id)).toEqual(['payments', 'refunds']);
    expect(countKbSiteDescendants(index.byId.get('billing')!)).toBe(3);
    expect(flattenKbSiteIndex(index).map((node) => node.id)).toEqual([
      'start',
      'billing',
      'payments',
      'refunds',
      'eu',
      'orphan'
    ]);
  });
});

describe('resolveKbSiteBreadcrumbLayout', () => {
  it('collapses deep trails and uses a back link on narrow screens in auto', () => {
    expect(resolveKbSiteBreadcrumbLayout('auto', 2)).toEqual({ wide: 'full', narrow: 'back' });
    expect(resolveKbSiteBreadcrumbLayout('auto', 4)).toEqual({ wide: 'collapsed', narrow: 'back' });
  });

  it('keeps an explicit style everywhere', () => {
    expect(resolveKbSiteBreadcrumbLayout('full', 5)).toEqual({ wide: 'full', narrow: 'full' });
  });
});

describe('buildKbSiteThemeStyle', () => {
  it('ignores the accent while following the academy theme', () => {
    const style = buildKbSiteThemeStyle({ ...DEFAULT_KB_SITE_SETTINGS, accent: '#ff0000' }, 'bold');

    expect(style).not.toContain('#ff0000');
  });

  it('applies the accent on top of an explicit theme', () => {
    const style = buildKbSiteThemeStyle({ ...DEFAULT_KB_SITE_SETTINGS, theme: 'classic', accent: '#ff0000' }, null);

    expect(style).toContain('--landing-accent: #ff0000');
  });
});

describe('splitKbSearchSnippet', () => {
  it('marks highlighted words and keeps the rest as text', () => {
    expect(splitKbSearchSnippet('request a <mark>refund</mark> within 14 days')).toEqual([
      { text: 'request a ', match: false },
      { text: 'refund', match: true },
      { text: ' within 14 days', match: false }
    ]);
  });

  it('treats other tags as plain text', () => {
    expect(splitKbSearchSnippet('<b>bold</b>')).toEqual([{ text: '<b>bold</b>', match: false }]);
  });
});

describe('suggestKbSitePages', () => {
  const titled = [
    { ...makePage('certificates', null), title: 'Certificates' },
    { ...makePage('refunds', null), title: 'Refund policy' },
    { ...makePage('password', null), title: 'Reset your password' }
  ];

  it('finds titles close to a misspelled word', () => {
    expect(suggestKbSitePages(titled, 'certficate').map((page) => page.id)).toEqual(['certificates']);
    expect(suggestKbSitePages(titled, 'pasword reset').map((page) => page.id)).toEqual(['password']);
  });

  it('ignores short words', () => {
    expect(suggestKbSitePages(titled, 'the a')).toEqual([]);
  });
});

describe('getKbSiteTopicColor', () => {
  it('gives neighbouring topics different colours', () => {
    const colors = [0, 1, 2, 3, 4, 5].map(getKbSiteTopicColor);

    expect(new Set(colors).size).toBe(6);
    expect(getKbSiteTopicColor(8)).toBe(getKbSiteTopicColor(0));
  });
});

describe('getKbSiteSummary', () => {
  it('keeps the first sentence', () => {
    expect(getKbSiteSummary('Set up your account. Start here New to the academy?')).toBe('Set up your account.');
    expect(getKbSiteSummary('No full stop')).toBe('No full stop');
  });
});

describe('getKbSiteStarterPages', () => {
  const index = buildKbSiteIndex([
    { id: 'billing', parentId: null, title: 'Billing', slug: 'billing', sortOrder: 0, icon: null, excerpt: '' },
    { id: 'refunds', parentId: 'billing', title: 'Refunds', slug: 'refunds', sortOrder: 0, icon: null, excerpt: '' }
  ]);

  it('lists popular pages that are on the site', () => {
    expect(getKbSiteStarterPages(index, ['gone', 'refunds'])).toEqual({
      kind: 'popular',
      pages: [index.byId.get('refunds')]
    });
  });

  it('falls back to reading order without views', () => {
    expect(getKbSiteStarterPages(index, []).pages.map((node) => node.id)).toEqual(['billing', 'refunds']);
  });
});

describe('prepareKbSiteArticle', () => {
  it('gives headings unique ids across blocks and lists them in order', () => {
    const { blocks, outline } = prepareKbSiteArticle([
      { id: 'a', type: 'note', data: {}, content: '<h2>Setup</h2><p>One</p>' },
      { id: 'b', type: 'video', data: {}, content: null },
      { id: 'c', type: 'note', data: {}, content: '<h2>Setup</h2><h3>Details</h3>' }
    ]);

    expect(outline.map((item) => item.id)).toEqual(['setup', 'setup-2', 'details']);
    expect(blocks[0].content).toContain('id="setup"');
    expect(blocks[1].content).toBe('');
  });

  it('uses readable anchors as ids and keeps the stable id of each heading', () => {
    const { blocks, outline } = prepareKbSiteArticle([
      {
        id: 'a',
        type: 'note',
        data: {},
        content: '<h2 id="0b1c" data-toc-id="0b1c">Install the CLI</h2><h4 data-toc-id="9f2e">Flags</h4>'
      }
    ]);

    expect(blocks[0].content).toBe(
      '<h2 id="install-the-cli" data-toc-id="0b1c">Install the CLI</h2><h4 id="flags" data-toc-id="9f2e">Flags</h4>'
    );
    expect(outline).toEqual([{ id: 'install-the-cli', title: 'Install the CLI', level: 2 }]);
  });

  it('points links to other help pages at the site address, keeping their section', () => {
    const { blocks } = prepareKbSiteArticle(
      [{ id: 'a', type: 'note', data: {}, content: '<a href="/kb/refunds#timing" class="kb-page-link">Timing</a>' }],
      '/help'
    );

    expect(blocks[0].content).toBe('<a href="/help/refunds#timing" class="kb-page-link">Timing</a>');
  });
});

describe('getKbSiteBasePath', () => {
  it('builds the root path from the address', () => {
    expect(getKbSiteBasePath({ address: { path: 'docs', name: null } })).toBe('/docs');
  });
});

describe('getKbSiteMemberAccess', () => {
  const spaces = [
    { id: 'help', visibility: 'anyone' },
    { id: 'handbook', visibility: 'members' }
  ];

  it('tells a visitor how many member pages sign-in unlocks', () => {
    expect(getKbSiteMemberAccess({ readerScope: 'anonymous', hiddenMemberPageCount: 3, spaces })).toEqual({
      memberSpaceIds: [],
      lockedPageCount: 3
    });
  });

  it('marks member spaces for a signed-in member', () => {
    expect(getKbSiteMemberAccess({ readerScope: 'member', hiddenMemberPageCount: 0, spaces })).toEqual({
      memberSpaceIds: ['handbook'],
      lockedPageCount: 0
    });
  });
});

describe('help site spaces', () => {
  const helpCenter = { id: 'help', name: 'Help center', slug: 'help-center', icon: '🌐', visibility: 'anyone' };
  const handbook = {
    id: 'handbook',
    name: 'Student handbook',
    slug: 'student-handbook',
    icon: '🎓',
    visibility: 'members'
  };
  const empty = { id: 'empty', name: 'Empty', slug: 'empty', icon: null, visibility: 'anyone' };
  const spacePages: KbSitePageItem[] = [
    { ...makePage('billing', null, 1), spaceId: 'help' },
    { ...makePage('refunds', 'billing'), spaceId: 'help' },
    { ...makePage('start', null, 0), spaceId: 'help' },
    { ...makePage('rules', null), spaceId: 'handbook' }
  ];
  const spaceIndex = buildKbSiteIndex(spacePages);

  it('groups top-level pages by space in space order and skips spaces without pages', () => {
    const sections = listKbSiteSpaceSections(spaceIndex, [handbook, empty, helpCenter]);

    expect(sections.map((section) => section.space.slug)).toEqual(['student-handbook', 'help-center']);
    expect(sections[1].roots.map((root) => root.id)).toEqual(['start', 'billing']);
  });

  it('names the space beside a result only when the site has more than one', () => {
    const grouped = listKbSiteSpaceSections(spaceIndex, [helpCenter, handbook]);
    const single = listKbSiteSpaceSections(spaceIndex, [helpCenter]);

    expect(getKbSiteResultContext(spaceIndex, grouped, 'refunds')).toBe('Help center · billing');
    expect(getKbSiteResultContext(spaceIndex, grouped, 'rules')).toBe('Student handbook');
    expect(getKbSiteResultContext(spaceIndex, single, 'refunds')).toBe('billing');
    expect(getKbSiteResultContext(spaceIndex, single, 'start')).toBeNull();
  });

  it('keeps the sidebar tree and previous/next inside the article space when the site has several spaces', () => {
    const grouped = listKbSiteSpaceSections(spaceIndex, [helpCenter, handbook]);
    const single = listKbSiteSpaceSections(spaceIndex, [helpCenter]);
    const handbookRoots = getKbSiteNavigationRoots(spaceIndex, grouped, 'rules');
    const helpRoots = getKbSiteNavigationRoots(spaceIndex, grouped, 'refunds');

    expect(handbookRoots.map((root) => root.id)).toEqual(['rules']);
    expect(flattenKbSiteRoots(helpRoots).map((node) => node.id)).toEqual(['start', 'billing', 'refunds']);
    expect(getKbSiteNavigationRoots(spaceIndex, single, 'refunds')).toBe(spaceIndex.roots);
  });

  it('builds the space address under the site path', () => {
    expect(getKbSiteSpacePath('/help', 'student-handbook')).toBe('/help/s/student-handbook');
  });
});

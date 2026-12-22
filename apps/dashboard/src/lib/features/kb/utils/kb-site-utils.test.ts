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

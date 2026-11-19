import { describe, expect, it } from 'vitest';
import {
  areRedirectRowsEqual,
  collectFormBlocks,
  filterPages,
  getRevisionPageTitles,
  humanizeFieldKey,
  mapRedirectIssues,
  slugifyTitle,
  suggestDuplicateSlug,
  summarizeSubmission,
  trimRedirectRows,
  validatePageSlug
} from './manage-utils';
import type { SitePageSummary } from '../../utils/types';

function pageFixture(overrides: Partial<SitePageSummary>): SitePageSummary {
  return {
    id: 'page-1',
    siteId: 'site-1',
    kind: 'CUSTOM',
    slug: 'about',
    title: 'About us',
    seo: {},
    showInNav: false,
    access: 'public',
    status: 'DRAFT',
    draftVersion: 1,
    position: 0,
    updatedByProfileId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    hasUnpublishedChanges: false,
    ...overrides
  } as SitePageSummary;
}

describe('slugifyTitle', () => {
  it('lowercases, strips accents and collapses separators', () => {
    expect(slugifyTitle('  Café & Bar — Menu!  ')).toBe('cafe-bar-menu');
  });

  it('returns an empty string for titles without letters or digits', () => {
    expect(slugifyTitle('!!!')).toBe('');
  });
});

describe('validatePageSlug', () => {
  it('flags empty, malformed, reserved and duplicate slugs', () => {
    expect(validatePageSlug('  ', [])).toBe('required');
    expect(validatePageSlug('Bad Slug', [])).toBe('invalid');
    expect(validatePageSlug('courses', [])).toBe('reserved');
    expect(validatePageSlug('about', ['about'])).toBe('taken');
  });

  it('accepts nested lowercase paths and tolerates surrounding slashes', () => {
    expect(validatePageSlug('/bootcamps/data/', [])).toBeNull();
  });

  it('rejects underscore-prefixed slugs as reserved', () => {
    expect(validatePageSlug('_internal', [])).not.toBeNull();
  });
});

describe('filterPages', () => {
  const pages = [
    pageFixture({ id: 'a', title: 'About', slug: 'about', status: 'PUBLISHED' }),
    pageFixture({ id: 'b', title: 'Hire talent', slug: 'hire', status: 'PUBLISHED', hasUnpublishedChanges: true }),
    pageFixture({ id: 'c', title: 'Secret', slug: 'secret', status: 'DRAFT' })
  ];

  it('filters by status', () => {
    expect(filterPages(pages, '', 'published').map((page) => page.id)).toEqual(['a']);
    expect(filterPages(pages, '', 'changed').map((page) => page.id)).toEqual(['b']);
    expect(filterPages(pages, '', 'draft').map((page) => page.id)).toEqual(['c']);
  });

  it('searches title and path', () => {
    expect(filterPages(pages, 'HIRE', 'all').map((page) => page.id)).toEqual(['b']);
    expect(filterPages(pages, '/secret', 'all').map((page) => page.id)).toEqual(['c']);
  });
});

describe('suggestDuplicateSlug', () => {
  it('appends copy and a counter when taken', () => {
    expect(suggestDuplicateSlug('about', [])).toBe('about-copy');
    expect(suggestDuplicateSlug('about', ['about-copy'])).toBe('about-copy-2');
  });
});

describe('redirect helpers', () => {
  it('maps duplicate and invalid paths to translation keys', () => {
    const errors = mapRedirectIssues([
      { fromPath: '/a', toPath: '/b', permanent: true },
      { fromPath: '/a', toPath: '/c', permanent: false },
      { fromPath: 'nope', toPath: '/d', permanent: true },
      { fromPath: '/e', toPath: 'ftp://x', permanent: true }
    ]);

    expect(errors['1.fromPath']).toBe('site.redirects.errors.duplicate');
    expect(errors['2.fromPath']).toBe('site.redirects.errors.from_invalid');
    expect(errors['3.toPath']).toBe('site.redirects.errors.to_invalid');
    expect(errors['0.fromPath']).toBeUndefined();
  });

  it('returns no errors for valid rows', () => {
    expect(mapRedirectIssues([{ fromPath: '/old', toPath: 'https://example.com', permanent: true }])).toEqual({});
  });

  it('trims rows and drops fully empty ones', () => {
    expect(
      trimRedirectRows([
        { fromPath: ' /a ', toPath: ' /b ', permanent: true },
        { fromPath: ' ', toPath: '', permanent: true }
      ])
    ).toEqual([{ fromPath: '/a', toPath: '/b', permanent: true }]);
  });

  it('compares rows by value', () => {
    const rows = [{ fromPath: '/a', toPath: '/b', permanent: true }];

    expect(areRedirectRowsEqual(rows, [{ ...rows[0] }])).toBe(true);
    expect(areRedirectRowsEqual(rows, [{ ...rows[0], permanent: false }])).toBe(false);
  });
});

describe('form helpers', () => {
  it('collects each block once and keeps blocks seen earlier', () => {
    const blocks = collectFormBlocks(
      [
        { blockId: 'b2', pageId: 'p2' },
        { blockId: 'b2', pageId: 'p2' }
      ],
      [{ blockId: 'b1', pageId: 'p1' }]
    );

    expect(blocks).toEqual([
      { blockId: 'b1', pageId: 'p1' },
      { blockId: 'b2', pageId: 'p2' }
    ]);
  });

  it('humanizes field keys', () => {
    expect(humanizeFieldKey('first_name')).toBe('First name');
    expect(humanizeFieldKey('emailAddress')).toBe('Email address');
  });

  it('summarizes text fields only and truncates', () => {
    expect(summarizeSubmission({ name: 'Ada', agree: true, message: 'Hello' })).toBe('Ada · Hello');
    expect(summarizeSubmission({ message: 'x'.repeat(200) }, 10)).toHaveLength(10);
  });
});

describe('getRevisionPageTitles', () => {
  it('resolves titles and counts deleted pages', () => {
    const result = getRevisionPageTitles({ changedPageIds: ['a', 'gone'] }, [{ id: 'a', title: 'About' }]);

    expect(result).toEqual({ titles: ['About'], deletedCount: 1 });
  });
});

import { describe, expect, it } from 'vitest';
import {
  collectKbPageSubtreeIds,
  listKbPageAncestors,
  listKbPageMoveTargets,
  pickRecentKbPages,
  kbPageReaderLabelKey,
  readKbPageSpace,
  searchKbPages
} from './kb-page-navigation-utils';

function makePage(
  id: string,
  overrides: Partial<{
    parentId: string | null;
    title: string;
    visibility: string;
    canWrite: boolean;
    plainText: string;
    updatedAt: string;
  }> = {}
) {
  return {
    id,
    title: overrides.title ?? id,
    parentId: overrides.parentId ?? null,
    visibility: overrides.visibility ?? 'team',
    canWrite: overrides.canWrite ?? true,
    plainText: overrides.plainText ?? '',
    updatedAt: overrides.updatedAt ?? '2026-01-01T00:00:00.000Z'
  };
}

const pages = [
  makePage('root'),
  makePage('child', { parentId: 'root' }),
  makePage('grandchild', { parentId: 'child' }),
  makePage('sibling', { title: 'Billing guide', plainText: 'refund steps' }),
  makePage('private', { visibility: 'private' })
];

describe('listKbPageAncestors', () => {
  it('returns ancestors from the root down', () => {
    expect(listKbPageAncestors(pages, 'grandchild').map((kbPage) => kbPage.id)).toEqual(['root', 'child']);
  });

  it('stops on a cycle', () => {
    const looped = [makePage('a', { parentId: 'b' }), makePage('b', { parentId: 'a' })];

    expect(listKbPageAncestors(looped, 'a').map((kbPage) => kbPage.id)).toEqual(['b']);
  });
});

describe('listKbPageMoveTargets', () => {
  it('excludes the page, its descendants and other audiences', () => {
    expect(collectKbPageSubtreeIds(pages, 'root')).toEqual(new Set(['root', 'child', 'grandchild']));
    expect(listKbPageMoveTargets(pages, 'child').map((kbPage) => kbPage.id)).toEqual(['root', 'sibling']);
  });

  it('excludes pages the reader cannot write', () => {
    const readOnly = makePage('read-only', { canWrite: false });

    expect(listKbPageMoveTargets([...pages, readOnly], 'child').map((kbPage) => kbPage.id)).toEqual([
      'root',
      'sibling'
    ]);
  });
});

describe('searchKbPages', () => {
  it('ranks title matches before text matches and skips the excluded page', () => {
    const textMatch = makePage('text', { title: 'Payments', plainText: 'billing cycle' });
    const result = searchKbPages([...pages, textMatch], 'billing', { excludeId: 'root' });

    expect(result.map((kbPage) => kbPage.id)).toEqual(['sibling', 'text']);
  });

  it('returns nothing for a blank query', () => {
    expect(searchKbPages(pages, '  ')).toEqual([]);
  });
});

describe('pickRecentKbPages', () => {
  it('keeps recent order and tops up with the latest edited pages', () => {
    const dated = [
      makePage('old', { updatedAt: '2026-01-01T00:00:00.000Z' }),
      makePage('new', { updatedAt: '2026-03-01T00:00:00.000Z' }),
      makePage('seen', { updatedAt: '2026-02-01T00:00:00.000Z' })
    ];

    expect(pickRecentKbPages(dated, ['seen', 'missing'], 2).map((kbPage) => kbPage.id)).toEqual(['seen', 'new']);
  });
});

describe('readKbPageSpace', () => {
  it('reads the space a page belongs to', () => {
    expect(readKbPageSpace({ spaceId: 's1', spaceName: 'Customer Help', spaceIcon: '🛟' })).toEqual({
      id: 's1',
      name: 'Customer Help',
      icon: '🛟'
    });
  });

  it('returns null for a page outside any space', () => {
    expect(readKbPageSpace({ spaceId: null, spaceName: null, spaceIcon: null })).toBeNull();
  });
});

describe('kbPageReaderLabelKey', () => {
  it('names the space readers once a page is published', () => {
    const page = { spaceId: 's1', spaceVisibility: 'anyone', status: 'published' };

    expect(kbPageReaderLabelKey(page, false)).toBe('kb.spaces.readers.anyone.label');
  });

  it('keeps a draft to the team whatever the space allows', () => {
    const page = { spaceId: 's1', spaceVisibility: 'members', status: 'draft' };

    expect(kbPageReaderLabelKey(page, true)).toBe('kb.spaces.readers.team.label');
  });

  it('names the owner or the shared people for a private page', () => {
    const page = { spaceId: null, spaceVisibility: null, status: 'draft' };

    expect(kbPageReaderLabelKey(page, true)).toBe('kb.details.audience_private');
    expect(kbPageReaderLabelKey(page, false)).toBe('kb.details.audience_shared');
  });
});

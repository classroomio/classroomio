import { describe, expect, it } from 'vitest';
import {
  applyKbPageMove,
  climbKbPageDropAnchor,
  kbSidebarDropPosition,
  listKbPageSiblings,
  moveKbSpaceId,
  planKbPageMove
} from './kb-sidebar-dnd-utils';
import type { SidebarKbPageItem } from './types';

const viewer = { userId: 'me', isTeamMember: true };

function makePage(overrides: Partial<SidebarKbPageItem> & { id: string }): SidebarKbPageItem {
  return {
    organizationId: 'org',
    ownerId: 'me',
    title: overrides.id,
    visibility: 'team',
    spaceId: 'space-a',
    parentId: null,
    sortOrder: 0,
    updatedAt: '2026-01-01T00:00:00.000Z',
    canWrite: true,
    ...overrides
  } as SidebarKbPageItem;
}

const pages = [
  makePage({ id: 'a1', sortOrder: 0 }),
  makePage({ id: 'a2', sortOrder: 1 }),
  makePage({ id: 'a3', sortOrder: 2 }),
  makePage({ id: 'a1-child', parentId: 'a1', sortOrder: 0 }),
  makePage({ id: 'a1-grandchild', parentId: 'a1-child', sortOrder: 0 }),
  makePage({ id: 'b1', spaceId: 'space-b', sortOrder: 0 }),
  makePage({ id: 'p1', spaceId: null, visibility: 'private', sortOrder: 0 }),
  makePage({ id: 'p2', spaceId: null, visibility: 'private', sortOrder: 1 }),
  makePage({ id: 'locked', sortOrder: 3, canWrite: false })
];

function order(list: SidebarKbPageItem[], placement: Parameters<typeof listKbPageSiblings>[1]) {
  return listKbPageSiblings(list, placement).map((kbPage) => kbPage.id);
}

describe('kbSidebarDropPosition', () => {
  it('splits rows into before, inside and after zones', () => {
    expect(kbSidebarDropPosition(0.1, true)).toBe('before');
    expect(kbSidebarDropPosition(0.5, true)).toBe('inside');
    expect(kbSidebarDropPosition(0.9, true)).toBe('after');
    expect(kbSidebarDropPosition(0.4, false)).toBe('before');
    expect(kbSidebarDropPosition(0.6, false)).toBe('after');
  });
});

describe('planKbPageMove', () => {
  it('reorders among siblings', () => {
    const move = planKbPageMove(pages, 'a3', { kind: 'page', kbPageId: 'a1', position: 'before' }, viewer);

    expect(move).toEqual({ kbPageId: 'a3', parentId: null, spaceId: 'space-a', position: 0 });
  });

  it('returns null when the page would stay where it is', () => {
    expect(planKbPageMove(pages, 'a2', { kind: 'page', kbPageId: 'a1', position: 'after' }, viewer)).toBeNull();
    expect(planKbPageMove(pages, 'a2', { kind: 'page', kbPageId: 'a3', position: 'before' }, viewer)).toBeNull();
  });

  it('nests a page as the last child', () => {
    const move = planKbPageMove(pages, 'a2', { kind: 'page', kbPageId: 'a1', position: 'inside' }, viewer);

    expect(move).toEqual({ kbPageId: 'a2', parentId: 'a1', spaceId: 'space-a', position: 1 });
  });

  it('refuses a drop into the page itself or its descendants', () => {
    expect(planKbPageMove(pages, 'a1', { kind: 'page', kbPageId: 'a1', position: 'inside' }, viewer)).toBeNull();
    expect(
      planKbPageMove(pages, 'a1', { kind: 'page', kbPageId: 'a1-grandchild', position: 'inside' }, viewer)
    ).toBeNull();
    expect(
      planKbPageMove(pages, 'a1', { kind: 'page', kbPageId: 'a1-grandchild', position: 'before' }, viewer)
    ).toBeNull();
  });

  it('moves a page to another space and its top level', () => {
    expect(planKbPageMove(pages, 'a1-child', { kind: 'space', spaceId: 'space-b' }, viewer)).toEqual({
      kbPageId: 'a1-child',
      parentId: null,
      spaceId: 'space-b',
      position: 1
    });
    expect(planKbPageMove(pages, 'a2', { kind: 'page', kbPageId: 'b1', position: 'before' }, viewer)).toEqual({
      kbPageId: 'a2',
      parentId: null,
      spaceId: 'space-b',
      position: 0
    });
  });

  it('refuses pages the viewer cannot edit and parents they cannot edit', () => {
    expect(planKbPageMove(pages, 'locked', { kind: 'page', kbPageId: 'a1', position: 'before' }, viewer)).toBeNull();
    expect(planKbPageMove(pages, 'a1', { kind: 'page', kbPageId: 'locked', position: 'inside' }, viewer)).toBeNull();
  });

  it('keeps private pages out of spaces and team pages out of the private section', () => {
    expect(planKbPageMove(pages, 'p1', { kind: 'space', spaceId: 'space-a' }, viewer)).toBeNull();
    expect(planKbPageMove(pages, 'p1', { kind: 'page', kbPageId: 'a1', position: 'inside' }, viewer)).toBeNull();
    expect(planKbPageMove(pages, 'a1', { kind: 'private' }, viewer)).toBeNull();
    expect(planKbPageMove(pages, 'p2', { kind: 'page', kbPageId: 'p1', position: 'before' }, viewer)).toEqual({
      kbPageId: 'p2',
      parentId: null,
      spaceId: null,
      position: 0
    });
  });

  it('moves a shared private page to its owner top level', () => {
    const shared = [
      ...pages,
      makePage({ id: 'theirs', ownerId: 'them', visibility: 'private', spaceId: null, parentId: 'p1' })
    ];

    expect(planKbPageMove(shared, 'theirs', { kind: 'private', ownerId: 'them' }, viewer)).toMatchObject({
      parentId: null,
      spaceId: null
    });
    expect(planKbPageMove(shared, 'theirs', { kind: 'private' }, viewer)).toBeNull();
  });

  it('lets only team members move pages into spaces', () => {
    const student = { userId: 'me', isTeamMember: false };

    expect(planKbPageMove(pages, 'a1-child', { kind: 'space', spaceId: 'space-b' }, student)).toBeNull();
  });
});

describe('applyKbPageMove', () => {
  it('renumbers the new siblings and carries subpages to the new space', () => {
    const next = applyKbPageMove(pages, { kbPageId: 'a1', parentId: null, spaceId: 'space-b', position: 0 });

    expect(order(next, { parentId: null, spaceId: 'space-b', visibility: 'team', ownerId: 'me' })).toEqual([
      'a1',
      'b1'
    ]);
    expect(next.find((kbPage) => kbPage.id === 'a1-grandchild')?.spaceId).toBe('space-b');
    expect(order(next, { parentId: null, spaceId: 'space-a', visibility: 'team', ownerId: 'me' })).toEqual([
      'a2',
      'a3',
      'locked'
    ]);
  });

  it('reorders within the same parent', () => {
    const next = applyKbPageMove(pages, { kbPageId: 'a3', parentId: null, spaceId: 'space-a', position: 0 });

    expect(order(next, { parentId: null, spaceId: 'space-a', visibility: 'team', ownerId: 'me' })).toEqual([
      'a3',
      'a1',
      'a2',
      'locked'
    ]);
  });
});

describe('moveKbSpaceId', () => {
  it('moves a space before or after another', () => {
    expect(moveKbSpaceId(['a', 'b', 'c'], 'c', 'a', 'before')).toEqual(['c', 'a', 'b']);
    expect(moveKbSpaceId(['a', 'b', 'c'], 'a', 'c', 'after')).toEqual(['b', 'c', 'a']);
  });

  it('returns null when the order does not change', () => {
    expect(moveKbSpaceId(['a', 'b', 'c'], 'a', 'b', 'before')).toBeNull();
    expect(moveKbSpaceId(['a', 'b'], 'a', 'a', 'after')).toBeNull();
  });
});

describe('climbKbPageDropAnchor', () => {
  it('climbs from the last page of a branch to its ancestors', () => {
    expect(climbKbPageDropAnchor(pages, 'a1-grandchild', 1)).toEqual({ kbPageId: 'a1-child', climbed: 1 });
    expect(climbKbPageDropAnchor(pages, 'a1-grandchild', 5)).toEqual({ kbPageId: 'a1', climbed: 2 });
  });

  it('stays on a page that is not the last of its siblings', () => {
    const withSibling = [...pages, makePage({ id: 'a1-child-2', parentId: 'a1', sortOrder: 1 })];

    expect(climbKbPageDropAnchor(withSibling, 'a1-grandchild', 5)).toEqual({ kbPageId: 'a1-child', climbed: 1 });
  });
});

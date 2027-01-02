import { describe, expect, it } from 'vitest';
import {
  buildKbPageTree,
  kbSpaceCollapsedKey,
  partitionSidebarSections,
  revealKbPageInTree
} from './kb-page-tree-utils';
import type { SidebarKbPageItem } from '../utils/types';

function makeKbPage(overrides: Partial<SidebarKbPageItem> = {}): SidebarKbPageItem {
  return {
    id: 'kb-page-1',
    organizationId: 'org-1',
    ownerId: 'user-1',
    title: 'KbPage',
    content: '',
    plainText: '',
    origin: 'organization',
    visibility: 'private',
    slug: null,
    isPinned: false,
    isTemplate: false,
    courseId: null,
    lessonId: null,
    videoAnchors: [],
    convertedCourseId: null,
    parentId: null,
    sortOrder: 0,
    coverImageUrl: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    courseTitle: null,
    lessonTitle: null,
    ownerFullname: 'Owner',
    isFavorited: false,
    canWrite: true,
    tags: [],
    ...overrides
  };
}

describe('partitionSidebarSections', () => {
  it('places favorited pages only in favorites', () => {
    const kbPages = [
      makeKbPage({ id: 'fav-1', isFavorited: true }),
      makeKbPage({ id: 'private-1', ownerId: 'user-1' })
    ];

    const sections = partitionSidebarSections(kbPages, 'user-1');

    expect(sections.favorites.map((kbPage) => kbPage.id)).toEqual(['fav-1']);
    expect(sections.private.map((kbPage) => kbPage.id)).toEqual(['private-1']);
  });

  it('routes team pages to workspace', () => {
    const kbPages = [makeKbPage({ id: 'team-1', visibility: 'team', ownerId: 'user-1' })];
    const sections = partitionSidebarSections(kbPages, 'user-1');

    expect(sections.workspace.map((kbPage) => kbPage.id)).toEqual(['team-1']);
    expect(sections.private).toEqual([]);
  });

  it('routes public pages to workspace for owners and teammates', () => {
    const kbPages = [
      makeKbPage({ id: 'public-mine', visibility: 'public', ownerId: 'user-1' }),
      makeKbPage({ id: 'public-theirs', visibility: 'public', ownerId: 'user-2' })
    ];
    const sections = partitionSidebarSections(kbPages, 'user-1');

    expect(sections.workspace.map((kbPage) => kbPage.id)).toEqual(['public-mine', 'public-theirs']);
    expect(sections.private).toEqual([]);
    expect(sections.shared).toEqual([]);
  });
});

describe('buildKbPageTree', () => {
  it('nests children under parents', () => {
    const kbPages = [
      makeKbPage({ id: 'parent', parentId: null, sortOrder: 0 }),
      makeKbPage({ id: 'child', parentId: 'parent', sortOrder: 1, title: 'Child' })
    ];

    const tree = buildKbPageTree(kbPages);

    expect(tree).toHaveLength(1);
    expect(tree[0]?.id).toBe('parent');
    expect(tree[0]?.children[0]?.id).toBe('child');
  });
});

describe('revealKbPageInTree', () => {
  const kbPages = [
    { id: 'intro', parentId: null, spaceId: 'handbook' },
    { id: 'friendly', parentId: 'intro', spaceId: 'handbook' },
    { id: 'deep', parentId: 'friendly', spaceId: 'handbook' }
  ];

  it('opens every ancestor and the collapsed space of the page', () => {
    const next = revealKbPageInTree(kbPages, 'deep', new Set([kbSpaceCollapsedKey('handbook'), 'other']));

    expect(next).toEqual(new Set(['other', 'friendly', 'intro']));
  });

  it('returns null when the page is already visible, so a collapse the user made is not undone', () => {
    expect(revealKbPageInTree(kbPages, 'friendly', new Set(['intro']))).toBeNull();
    expect(revealKbPageInTree(kbPages, 'intro', new Set())).toBeNull();
  });

  it('ignores pages that are not in the sidebar', () => {
    expect(revealKbPageInTree(kbPages, 'missing', new Set())).toBeNull();
  });
});

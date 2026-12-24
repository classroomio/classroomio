import { collectKbPageSubtreeIds } from './kb-page-navigation-utils';
import { compareKbPageSortOrder } from './kb-page-tree-utils';
import type { SidebarKbPageItem } from './types';

export type KbSidebarDropPosition = 'before' | 'after' | 'inside';

export type KbSidebarDropTarget =
  | { kind: 'page'; kbPageId: string; position: KbSidebarDropPosition }
  | { kind: 'space'; spaceId: string }
  | { kind: 'private'; ownerId?: string };

export type KbPageMove = {
  kbPageId: string;
  parentId: string | null;
  spaceId: string | null;
  position: number;
};

export type KbSidebarViewer = { userId: string; isTeamMember: boolean };

type KbPagePlacement = Pick<SidebarKbPageItem, 'parentId' | 'spaceId' | 'visibility' | 'ownerId'>;

/**
 * Where a pointer over a row drops: the top and bottom quarters place the page before or after the row, the middle
 * nests it inside. Rows that cannot take children split at the middle.
 */
export function kbSidebarDropPosition(offsetRatio: number, canNest: boolean): KbSidebarDropPosition {
  if (!canNest) return offsetRatio < 0.5 ? 'before' : 'after';
  if (offsetRatio < 0.25) return 'before';
  if (offsetRatio > 0.75) return 'after';

  return 'inside';
}

/**
 * Pages that share a placement, in sidebar order: the children of the parent, or the top level of a space, or the
 * owner's private top level. Mirrors how the server renumbers siblings.
 */
export function listKbPageSiblings(pages: SidebarKbPageItem[], placement: KbPagePlacement, excludeId?: string) {
  return pages
    .filter((kbPage) => {
      if (kbPage.id === excludeId) return false;
      if (placement.parentId) return kbPage.parentId === placement.parentId;
      if (kbPage.parentId) return false;
      if (placement.spaceId) return kbPage.spaceId === placement.spaceId;

      return !kbPage.spaceId && kbPage.visibility === placement.visibility && kbPage.ownerId === placement.ownerId;
    })
    .sort(compareKbPageSortOrder);
}

function canTakeTopLevel(
  moving: SidebarKbPageItem,
  container: { spaceId: string | null; ownerId: string | null },
  viewer: KbSidebarViewer
) {
  if (container.spaceId) return moving.visibility !== 'private' && viewer.isTeamMember;

  return moving.visibility === 'private' && moving.ownerId === viewer.userId && container.ownerId === viewer.userId;
}

function canNestUnder(moving: SidebarKbPageItem, parent: SidebarKbPageItem, subtreeIds: Set<string>) {
  return parent.canWrite && parent.visibility === moving.visibility && !subtreeIds.has(parent.id);
}

function resolvePlacement(
  pages: SidebarKbPageItem[],
  moving: SidebarKbPageItem,
  target: KbSidebarDropTarget,
  viewer: KbSidebarViewer,
  subtreeIds: Set<string>
): { placement: KbPagePlacement; anchor: { kbPageId: string; after: boolean } | null } | null {
  if (target.kind === 'space') {
    if (!canTakeTopLevel(moving, { spaceId: target.spaceId, ownerId: null }, viewer)) return null;

    return { placement: { ...moving, parentId: null, spaceId: target.spaceId }, anchor: null };
  }

  if (target.kind === 'private' && target.ownerId) {
    if (moving.visibility !== 'private' || moving.ownerId !== target.ownerId) return null;

    return { placement: { ...moving, parentId: null, spaceId: null }, anchor: null };
  }

  if (target.kind === 'private') {
    if (!canTakeTopLevel(moving, { spaceId: null, ownerId: viewer.userId }, viewer)) return null;

    return { placement: { ...moving, parentId: null, spaceId: null }, anchor: null };
  }

  const targetPage = pages.find((kbPage) => kbPage.id === target.kbPageId);
  if (!targetPage || subtreeIds.has(targetPage.id)) return null;

  if (target.position === 'inside') {
    if (!canNestUnder(moving, targetPage, subtreeIds)) return null;

    return { placement: { ...moving, parentId: targetPage.id, spaceId: targetPage.spaceId }, anchor: null };
  }

  const anchor = { kbPageId: targetPage.id, after: target.position === 'after' };
  if (targetPage.parentId) {
    const parent = pages.find((kbPage) => kbPage.id === targetPage.parentId);
    if (!parent || !canNestUnder(moving, parent, subtreeIds)) return null;

    return { placement: { ...moving, parentId: parent.id, spaceId: parent.spaceId }, anchor };
  }

  if (!canTakeTopLevel(moving, { spaceId: targetPage.spaceId, ownerId: targetPage.ownerId }, viewer)) return null;

  return { placement: { ...moving, parentId: null, spaceId: targetPage.spaceId }, anchor };
}

/**
 * The move a drop makes, or null when the drop is refused or leaves the page where it is. A page cannot land inside
 * itself or its own subpages, under a page the viewer cannot edit or of another audience, and private pages stay out
 * of spaces (and shared pages out of the private section).
 */
export function planKbPageMove(
  pages: SidebarKbPageItem[],
  kbPageId: string,
  target: KbSidebarDropTarget,
  viewer: KbSidebarViewer
): KbPageMove | null {
  const moving = pages.find((kbPage) => kbPage.id === kbPageId);
  if (!moving || !moving.canWrite) return null;

  const subtreeIds = collectKbPageSubtreeIds(pages, kbPageId);
  const resolved = resolvePlacement(pages, moving, target, viewer, subtreeIds);
  if (!resolved) return null;

  const { placement, anchor } = resolved;
  const siblings = listKbPageSiblings(pages, placement, kbPageId);
  const anchorIndex = anchor ? siblings.findIndex((kbPage) => kbPage.id === anchor.kbPageId) : -1;
  const position = anchor ? anchorIndex + (anchor.after ? 1 : 0) : siblings.length;

  const staysPut = placement.parentId === moving.parentId && placement.spaceId === moving.spaceId;
  if (staysPut) {
    const currentIndex = listKbPageSiblings(pages, moving).findIndex((kbPage) => kbPage.id === kbPageId);
    if (currentIndex === position) return null;
  }

  return { kbPageId, parentId: placement.parentId, spaceId: placement.spaceId, position };
}

/** The sidebar pages after a move: the page and its subpages take the new space, and its new siblings renumber. */
export function applyKbPageMove(pages: SidebarKbPageItem[], move: KbPageMove): SidebarKbPageItem[] {
  const subtreeIds = collectKbPageSubtreeIds(pages, move.kbPageId);
  const relocated = pages.map((kbPage) => {
    if (kbPage.id === move.kbPageId) return { ...kbPage, parentId: move.parentId, spaceId: move.spaceId };
    if (subtreeIds.has(kbPage.id)) return { ...kbPage, spaceId: move.spaceId };

    return kbPage;
  });

  const moved = relocated.find((kbPage) => kbPage.id === move.kbPageId);
  if (!moved) return pages;

  const siblings = listKbPageSiblings(relocated, moved, moved.id);
  const insertAt = Math.min(Math.max(move.position, 0), siblings.length);
  const ordered = [...siblings.slice(0, insertAt), moved, ...siblings.slice(insertAt)];
  const nextSortOrder = new Map(ordered.map((kbPage, index) => [kbPage.id, index]));

  return relocated.map((kbPage) => {
    const sortOrder = nextSortOrder.get(kbPage.id);

    return sortOrder === undefined || sortOrder === kbPage.sortOrder ? kbPage : { ...kbPage, sortOrder };
  });
}

/** The space order after dropping one space before or after another, or null when nothing changes. */
export function moveKbSpaceId(
  spaceIds: string[],
  draggedId: string,
  targetId: string,
  position: 'before' | 'after'
): string[] | null {
  if (draggedId === targetId || !spaceIds.includes(draggedId) || !spaceIds.includes(targetId)) return null;

  const remaining = spaceIds.filter((spaceId) => spaceId !== draggedId);
  const targetIndex = remaining.indexOf(targetId) + (position === 'after' ? 1 : 0);
  const next = [...remaining.slice(0, targetIndex), draggedId, ...remaining.slice(targetIndex)];

  return next.every((spaceId, index) => spaceId === spaceIds[index]) ? null : next;
}

/**
 * The page a drop "after" lands after when the pointer sits left of the row: from the last page of a branch, each
 * step left climbs to its parent while the branch is the last one of its parent. Returns how far it climbed.
 */
export function climbKbPageDropAnchor(
  pages: SidebarKbPageItem[],
  kbPageId: string,
  levels: number
): { kbPageId: string; climbed: number } {
  const byId = new Map(pages.map((kbPage) => [kbPage.id, kbPage]));
  let anchorId = kbPageId;
  let climbed = 0;

  while (climbed < levels) {
    const anchor = byId.get(anchorId);
    if (!anchor?.parentId || !byId.has(anchor.parentId)) break;

    const siblings = listKbPageSiblings(pages, anchor);
    if (siblings[siblings.length - 1]?.id !== anchorId) break;

    anchorId = anchor.parentId;
    climbed += 1;
  }

  return { kbPageId: anchorId, climbed };
}

export type KbSidebarDragItem = { kind: 'page' | 'space'; id: string; label: string; icon: string };

export type KbSidebarDropIndicator = { rowKey: string; position: KbSidebarDropPosition; depth: number };

export type KbSidebarDragOptions = {
  canDropPage: (kbPageId: string, target: KbSidebarDropTarget) => boolean;
  dropPage: (kbPageId: string, target: KbSidebarDropTarget) => void;
  canDropSpace: (spaceId: string, targetSpaceId: string, position: 'before' | 'after') => boolean;
  dropSpace: (spaceId: string, targetSpaceId: string, position: 'before' | 'after') => void;
  climbPage: (kbPageId: string, levels: number) => { kbPageId: string; climbed: number };
  expandPage: (kbPageId: string) => void;
  expandSpace: (spaceId: string) => void;
};

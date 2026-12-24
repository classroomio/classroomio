import type { SidebarKbPageItem } from '../utils/types';

export type KbPageTreeNode = SidebarKbPageItem & {
  children: KbPageTreeNode[];
};

export type SidebarSections = {
  favorites: SidebarKbPageItem[];
  private: SidebarKbPageItem[];
  shared: SidebarKbPageItem[];
  workspace: SidebarKbPageItem[];
};

export function getExpandedStorageKey(orgId: string) {
  return `kb-pages-sidebar-expanded:${orgId}`;
}

export function readExpandedKbPageIds(orgId: string): Set<string> {
  if (typeof window === 'undefined') {
    return new Set();
  }

  try {
    const raw = window.localStorage.getItem(getExpandedStorageKey(orgId));
    const parsed = raw ? (JSON.parse(raw) as string[]) : [];

    return new Set(parsed);
  } catch {
    return new Set();
  }
}

export function writeExpandedKbPageIds(orgId: string, ids: Set<string>) {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.setItem(getExpandedStorageKey(orgId), JSON.stringify(Array.from(ids)));
}

export function partitionSidebarSections(kbPages: SidebarKbPageItem[], userId: string): SidebarSections {
  const favorites = kbPages
    .filter((kbPage) => kbPage.isFavorited)
    .sort((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime());

  const favoriteIds = new Set(favorites.map((kbPage) => kbPage.id));

  const privateKbPages = kbPages.filter(
    (kbPage) => kbPage.ownerId === userId && kbPage.visibility === 'private' && !favoriteIds.has(kbPage.id)
  );

  const shared = kbPages.filter(
    (kbPage) => kbPage.ownerId !== userId && kbPage.visibility === 'private' && !favoriteIds.has(kbPage.id)
  );

  const workspace = kbPages.filter((kbPage) => kbPage.visibility !== 'private' && !favoriteIds.has(kbPage.id));

  return { favorites, private: privateKbPages, shared, workspace };
}

/** Sidebar order between sibling pages: position first, then the most recently edited. */
export function compareKbPageSortOrder(
  left: Pick<SidebarKbPageItem, 'sortOrder' | 'updatedAt'>,
  right: Pick<SidebarKbPageItem, 'sortOrder' | 'updatedAt'>
) {
  return left.sortOrder - right.sortOrder || new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime();
}

function sortTreeNodes(nodes: KbPageTreeNode[]) {
  nodes.sort(compareKbPageSortOrder);

  for (const node of nodes) {
    sortTreeNodes(node.children);
  }
}

export function buildKbPageTree(flat: SidebarKbPageItem[]): KbPageTreeNode[] {
  const nodes = new Map<string, KbPageTreeNode>();

  for (const kbPage of flat) {
    nodes.set(kbPage.id, { ...kbPage, children: [] });
  }

  const roots: KbPageTreeNode[] = [];

  for (const kbPage of flat) {
    const node = nodes.get(kbPage.id);

    if (!node) {
      continue;
    }

    if (kbPage.parentId && nodes.has(kbPage.parentId)) {
      nodes.get(kbPage.parentId)!.children.push(node);
      continue;
    }

    if (!kbPage.parentId) {
      roots.push(node);
    }
  }

  sortTreeNodes(roots);

  return roots;
}

/** The expanded-set key that marks a space as collapsed; spaces are open by default. */
export function kbSpaceCollapsedKey(spaceId: string) {
  return `collapsed:space:${spaceId}`;
}

/**
 * The expanded set that shows a page in the tree: every ancestor open and its space not collapsed.
 * Returns null when the page is already visible, so callers can skip the update.
 */
export function revealKbPageInTree(
  kbPages: Pick<SidebarKbPageItem, 'id' | 'parentId' | 'spaceId'>[],
  kbPageId: string,
  expandedIds: Set<string>
): Set<string> | null {
  const byId = new Map(kbPages.map((kbPage) => [kbPage.id, kbPage]));
  const kbPage = byId.get(kbPageId);
  if (!kbPage) return null;

  const ancestorIds: string[] = [];
  let parentId = kbPage.parentId;
  while (parentId && byId.has(parentId) && !ancestorIds.includes(parentId)) {
    ancestorIds.push(parentId);
    parentId = byId.get(parentId)?.parentId ?? null;
  }

  const collapsedSpaceKey = kbPage.spaceId ? kbSpaceCollapsedKey(kbPage.spaceId) : null;
  const isHidden =
    ancestorIds.some((id) => !expandedIds.has(id)) ||
    (collapsedSpaceKey !== null && expandedIds.has(collapsedSpaceKey));
  if (!isHidden) return null;

  const next = new Set([...expandedIds, ...ancestorIds]);
  if (collapsedSpaceKey) next.delete(collapsedSpaceKey);

  return next;
}

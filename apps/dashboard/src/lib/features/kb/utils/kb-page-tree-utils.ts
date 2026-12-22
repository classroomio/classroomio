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

function sortTreeNodes(nodes: KbPageTreeNode[]) {
  nodes.sort(
    (left, right) =>
      left.sortOrder - right.sortOrder || new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime()
  );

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

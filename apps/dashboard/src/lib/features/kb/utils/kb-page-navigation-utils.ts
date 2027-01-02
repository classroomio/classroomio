interface KbPageNavigationItem {
  id: string;
  title: string;
  parentId: string | null;
  visibility: string;
  canWrite?: boolean;
  plainText?: string;
  updatedAt: string;
}

const RECENT_LIMIT = 8;

function recentStorageKey(orgId: string) {
  return `kb-recent-pages:${orgId}`;
}

/**
 * The page's ancestors from the root down to its parent, as far as the loaded pages reach.
 */
export function listKbPageAncestors<T extends KbPageNavigationItem>(pages: T[], kbPageId: string): T[] {
  const pageById = new Map(pages.map((kbPage) => [kbPage.id, kbPage]));
  const ancestors: T[] = [];
  const visited = new Set<string>([kbPageId]);
  let parentId = pageById.get(kbPageId)?.parentId ?? null;

  while (parentId && !visited.has(parentId)) {
    const parent = pageById.get(parentId);
    if (!parent) break;

    visited.add(parentId);
    ancestors.unshift(parent);
    parentId = parent.parentId;
  }

  return ancestors;
}

/**
 * Ids of the page and every page nested below it.
 */
export function collectKbPageSubtreeIds(pages: KbPageNavigationItem[], kbPageId: string): Set<string> {
  const subtree = new Set<string>([kbPageId]);
  let grew = true;

  while (grew) {
    grew = false;

    for (const kbPage of pages) {
      if (kbPage.parentId && subtree.has(kbPage.parentId) && !subtree.has(kbPage.id)) {
        subtree.add(kbPage.id);
        grew = true;
      }
    }
  }

  return subtree;
}

/**
 * Pages a page can move under: same audience, writable by the reader, not the page itself or anything inside it.
 */
export function listKbPageMoveTargets<T extends KbPageNavigationItem>(pages: T[], kbPageId: string): T[] {
  const moving = pages.find((kbPage) => kbPage.id === kbPageId);
  if (!moving) return [];

  const excluded = collectKbPageSubtreeIds(pages, kbPageId);

  return pages.filter(
    (kbPage) => !excluded.has(kbPage.id) && kbPage.visibility === moving.visibility && kbPage.canWrite !== false
  );
}

/**
 * Pages whose title or text contains the query, title matches first.
 */
export function searchKbPages<T extends KbPageNavigationItem>(
  pages: T[],
  query: string,
  options: { excludeId?: string; limit?: number; extraText?: (kbPage: T) => string } = {}
): T[] {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return [];

  const candidates = pages.filter((kbPage) => kbPage.id !== options.excludeId);
  const titleMatches = candidates.filter((kbPage) => kbPage.title.toLowerCase().includes(normalizedQuery));
  const titleMatchIds = new Set(titleMatches.map((kbPage) => kbPage.id));
  const otherMatches = candidates.filter((kbPage) => {
    if (titleMatchIds.has(kbPage.id)) return false;

    const haystack = `${kbPage.plainText ?? ''} ${options.extraText?.(kbPage) ?? ''}`.toLowerCase();

    return haystack.includes(normalizedQuery);
  });

  return [...titleMatches, ...otherMatches].slice(0, options.limit ?? 20);
}

export function readRecentKbPageIds(orgId: string): string[] {
  if (typeof window === 'undefined') return [];

  try {
    const raw = window.localStorage.getItem(recentStorageKey(orgId));
    const parsed = raw ? JSON.parse(raw) : [];

    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberRecentKbPage(orgId: string, kbPageId: string) {
  if (typeof window === 'undefined') return;

  const recentIds = [kbPageId, ...readRecentKbPageIds(orgId).filter((id) => id !== kbPageId)].slice(0, RECENT_LIMIT);

  try {
    window.localStorage.setItem(recentStorageKey(orgId), JSON.stringify(recentIds));
  } catch {
    return;
  }
}

/**
 * Recently opened pages that still exist, topped up with the latest edited pages.
 */
export function pickRecentKbPages<T extends KbPageNavigationItem>(pages: T[], recentIds: string[], limit = 5): T[] {
  const pageById = new Map(pages.map((kbPage) => [kbPage.id, kbPage]));
  const recent = recentIds.map((id) => pageById.get(id)).filter((kbPage): kbPage is T => Boolean(kbPage));
  const recentSet = new Set(recent.map((kbPage) => kbPage.id));
  const latest = [...pages]
    .filter((kbPage) => !recentSet.has(kbPage.id))
    .sort((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime());

  return [...recent, ...latest].slice(0, limit);
}

/**
 * The page's space from the page response's space columns, or null for a page outside any space.
 */
export function readKbPageSpace(kbPage: {
  spaceId: string | null;
  spaceName: string | null;
  spaceIcon: string | null;
}): { id: string; name: string; icon: string | null } | null {
  if (!kbPage.spaceId || !kbPage.spaceName) return null;

  return { id: kbPage.spaceId, name: kbPage.spaceName, icon: kbPage.spaceIcon };
}

/**
 * Translation key for who can read a page: the space's readers once published, the team while it is a draft,
 * and the owner or the people it is shared with for a page outside any space.
 */
export function kbPageReaderLabelKey(
  kbPage: { spaceId: string | null; spaceVisibility: string | null; status: string | null },
  isOwnPage: boolean
): string {
  if (!kbPage.spaceId) {
    return isOwnPage ? 'kb.details.audience_private' : 'kb.details.audience_shared';
  }

  if (kbPage.status !== 'published') {
    return 'kb.spaces.readers.team.label';
  }

  return `kb.spaces.readers.${kbPage.spaceVisibility ?? 'team'}.label`;
}

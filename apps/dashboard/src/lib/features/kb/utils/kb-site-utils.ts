import type { OrgLandingPageTheme } from '@cio/ui/custom/org-landing-page/types';
import { themeStyle } from '@cio/ui/custom/org-landing-page/theme-style';
import type { TKbSiteBreadcrumbStyle, TKbSiteSettings } from '@cio/utils/validation/kb';
import { applyKbHeadingAnchors } from '@cio/utils/functions/kb-heading-anchors';
import type { PageOutlineItem, PageOutlineLevel } from '@cio/ui/custom/page-outline/types';
import type { KbSiteLandingLink } from './types';

export type KbSitePageItem = {
  id: string;
  parentId: string | null;
  title: string;
  slug: string;
  sortOrder: number;
  icon: string | null;
  excerpt: string;
  spaceId?: string | null;
};

export type KbSiteNode = KbSitePageItem & { children: KbSiteNode[] };

export type KbSiteSpace = {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  visibility: string;
};

export type KbSiteSpaceSection = { space: KbSiteSpace; roots: KbSiteNode[] };

export type KbSiteIndex = {
  roots: KbSiteNode[];
  byId: Map<string, KbSiteNode>;
  bySlug: Map<string, KbSiteNode>;
  parentOf: Map<string, KbSiteNode | null>;
};

export type KbSiteBreadcrumbLayout = 'full' | 'collapsed' | 'back';

const DEFAULT_KB_SITE_THEME: OrgLandingPageTheme = 'quartz';
const COLLAPSE_BREADCRUMBS_AFTER = 3;

function sortNodes(nodes: KbSiteNode[]) {
  nodes.sort((left, right) => left.sortOrder - right.sortOrder || left.title.localeCompare(right.title));
  nodes.forEach((node) => sortNodes(node.children));
}

/**
 * Builds the public page tree once so every layout can look up parents, siblings and paths
 * without walking the flat list again. Pages whose parent is missing become roots.
 */
export function buildKbSiteIndex(pages: KbSitePageItem[]): KbSiteIndex {
  const byId = new Map<string, KbSiteNode>(pages.map((page) => [page.id, { ...page, children: [] }]));
  const roots: KbSiteNode[] = [];
  const parentOf = new Map<string, KbSiteNode | null>();

  for (const node of byId.values()) {
    const parent = node.parentId ? byId.get(node.parentId) : undefined;
    parentOf.set(node.id, parent ?? null);

    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  sortNodes(roots);
  const bySlug = new Map(Array.from(byId.values()).map((node) => [node.slug, node]));

  return { roots, byId, bySlug, parentOf };
}

/** Returns the page and its ancestors, root first. */
export function getKbSitePath(index: KbSiteIndex, kbPageId: string): KbSiteNode[] {
  const path: KbSiteNode[] = [];
  const seen = new Set<string>();
  let current = index.byId.get(kbPageId) ?? null;

  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    current = index.parentOf.get(current.id) ?? null;
  }

  return path;
}

export function getKbSiteSiblings(index: KbSiteIndex, kbPageId: string): KbSiteNode[] {
  const parent = index.parentOf.get(kbPageId);

  return parent ? parent.children : index.roots;
}

export function countKbSiteDescendants(node: KbSiteNode): number {
  return node.children.reduce((total, child) => total + 1 + countKbSiteDescendants(child), 0);
}

export function flattenKbSiteDescendants(node: KbSiteNode): KbSiteNode[] {
  return node.children.flatMap((child) => [child, ...flattenKbSiteDescendants(child)]);
}

/** Lists pages in reading order, so previous and next follow the tree depth-first. */
export function flattenKbSiteIndex(index: KbSiteIndex): KbSiteNode[] {
  return flattenKbSiteRoots(index.roots);
}

/**
 * Picks the breadcrumb shown on wide screens. Auto keeps the whole trail until it gets deep, then
 * hides the middle; narrow screens always use the back link when the style is auto.
 */
export function resolveKbSiteBreadcrumbLayout(
  style: TKbSiteBreadcrumbStyle,
  ancestorCount: number
): { wide: KbSiteBreadcrumbLayout; narrow: KbSiteBreadcrumbLayout } {
  if (style === 'auto') {
    return { wide: ancestorCount > COLLAPSE_BREADCRUMBS_AFTER ? 'collapsed' : 'full', narrow: 'back' };
  }

  return { wide: style, narrow: style };
}

export function resolveKbSiteTheme(settings: TKbSiteSettings, landingTheme: string | null): OrgLandingPageTheme {
  return (settings.theme ?? landingTheme ?? DEFAULT_KB_SITE_THEME) as OrgLandingPageTheme;
}

/** CSS variables for the chosen theme, with the accent override applied on top. */
export function buildKbSiteThemeStyle(settings: TKbSiteSettings, landingTheme: string | null): string {
  const base = themeStyle(resolveKbSiteTheme(settings, landingTheme));
  const accent = settings.theme ? settings.accent : null;
  if (!accent) {
    return base;
  }

  return [
    base,
    `--landing-accent: ${accent}`,
    '--landing-accent-fg: #ffffff',
    `--landing-button-primary-bg: ${accent}`,
    '--landing-button-primary-fg: #ffffff',
    `--landing-button-tertiary-fg: ${accent}`
  ].join('; ');
}

export type KbSearchSnippetPart = { text: string; match: boolean };

const SNIPPET_HIGHLIGHT = /<mark>(.*?)<\/mark>/g;

/** Splits a search snippet into plain and highlighted parts so it renders as text, never as HTML. */
export function splitKbSearchSnippet(snippet: string): KbSearchSnippetPart[] {
  const parts: KbSearchSnippetPart[] = [];
  let cursor = 0;

  for (const found of snippet.matchAll(SNIPPET_HIGHLIGHT)) {
    const start = found.index ?? 0;
    if (start > cursor) {
      parts.push({ text: snippet.slice(cursor, start), match: false });
    }

    parts.push({ text: found[1], match: true });
    cursor = start + found[0].length;
  }

  if (cursor < snippet.length) {
    parts.push({ text: snippet.slice(cursor), match: false });
  }

  return parts;
}

function editDistance(left: string, right: string): number {
  const previous = Array.from({ length: right.length + 1 }, (_, column) => column);

  for (let row = 1; row <= left.length; row++) {
    let diagonal = previous[0];
    previous[0] = row;

    for (let column = 1; column <= right.length; column++) {
      const above = previous[column];
      const cost = left[row - 1] === right[column - 1] ? 0 : 1;
      previous[column] = Math.min(previous[column] + 1, previous[column - 1] + 1, diagonal + cost);
      diagonal = above;
    }
  }

  return previous[right.length];
}

function wordsOf(text: string) {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/**
 * Suggests pages whose titles are close to a misspelled query, such as "certficate" for "Certificates".
 * Used only when full-text search finds nothing, so it runs on the page titles the site already loaded.
 */
export function suggestKbSitePages(pages: KbSitePageItem[], query: string, limit = 5): KbSitePageItem[] {
  const queryWords = wordsOf(query).filter((word) => word.length >= 4);
  if (queryWords.length === 0) {
    return [];
  }

  const scored = pages.map((page) => {
    const titleWords = wordsOf(page.title);
    const score = queryWords.filter((queryWord) => {
      const allowed = queryWord.length >= 7 ? 2 : 1;

      return titleWords.some(
        (titleWord) =>
          editDistance(queryWord, titleWord) <= allowed ||
          editDistance(queryWord, titleWord.slice(0, queryWord.length)) <= allowed
      );
    }).length;

    return { page, score };
  });

  return scored
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score || left.page.title.localeCompare(right.page.title))
    .slice(0, limit)
    .map((entry) => entry.page);
}

const KB_SITE_TOPIC_COLORS = ['#0ea5e9', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899', '#ef4444', '#14b8a6', '#6366f1'];

/** A topic's colour from its position among the top-level topics, so neighbouring cards never share one. */
export function getKbSiteTopicColor(topicPosition: number): string {
  const position = Math.max(0, topicPosition);

  return KB_SITE_TOPIC_COLORS[position % KB_SITE_TOPIC_COLORS.length];
}

/** The first sentence of an excerpt, so a card shows a clean summary instead of text cut mid-heading. */
export function getKbSiteSummary(excerpt: string): string {
  const [firstSentence] = excerpt.split(/(?<=[.!?])\s+/);

  return firstSentence ?? '';
}

/** The help site's root path on the academy domain, such as `/help`. */
export function getKbSiteBasePath(settings: Pick<TKbSiteSettings, 'address'>): string {
  return `/${settings.address.path}`;
}

/**
 * The help site link the landing page shows, or null until an anonymous visitor can read at least one
 * published page in an "Anyone" space, so the academy never links to an empty or members-only site.
 */
export function resolveKbSiteLandingLink(site: {
  settings: Pick<TKbSiteSettings, 'address'>;
  pages: Array<{ spaceId: string | null }>;
  spaces: Array<{ id: string; visibility: string }>;
}): KbSiteLandingLink | null {
  const publicSpaceIds = new Set(site.spaces.filter((space) => space.visibility === 'anyone').map((space) => space.id));
  const hasPublicPage = site.pages.some((kbPage) => kbPage.spaceId !== null && publicSpaceIds.has(kbPage.spaceId));
  if (!hasPublicPage) return null;

  return { name: site.settings.address.name, href: getKbSiteBasePath(site.settings) };
}

const KB_SITE_PALETTE_LIMIT = 6;

/**
 * What the search palette lists before anything is typed: the most viewed pages, or the first pages
 * in reading order while the site has no views yet.
 */
export function getKbSiteStarterPages(
  index: KbSiteIndex,
  popularPageIds: string[]
): { kind: 'popular' | 'pages'; pages: KbSiteNode[] } {
  const popular = popularPageIds
    .map((kbPageId) => index.byId.get(kbPageId))
    .filter((node): node is KbSiteNode => Boolean(node))
    .slice(0, KB_SITE_PALETTE_LIMIT);

  if (popular.length > 0) {
    return { kind: 'popular', pages: popular };
  }

  const pages = flattenKbSiteIndex(index).slice(0, KB_SITE_PALETTE_LIMIT);

  return { kind: 'pages', pages };
}

/**
 * Where a search result sits, shown beside it: its space when the site has more than one, then its top-level
 * section. Null for a top-level page on a single-space site.
 */
export function getKbSiteResultContext(
  index: KbSiteIndex,
  spaceSections: KbSiteSpaceSection[],
  kbPageId: string
): string | null {
  const path = getKbSitePath(index, kbPageId);
  const sectionTitle = path.length > 1 ? path[0].title : null;
  const spaceId = index.byId.get(kbPageId)?.spaceId;
  const spaceName =
    spaceSections.length > 1 ? spaceSections.find((section) => section.space.id === spaceId)?.space.name : null;
  const parts = [spaceName, sectionTitle].filter((part): part is string => Boolean(part));

  return parts.length > 0 ? parts.join(' · ') : null;
}

/**
 * The spaces the reader can open that have pages, in space order, each with its top-level pages. The help site
 * groups the home by space only when there is more than one.
 */
export function listKbSiteSpaceSections(index: KbSiteIndex, spaces: KbSiteSpace[]): KbSiteSpaceSection[] {
  return spaces
    .map((space) => ({ space, roots: index.roots.filter((root) => root.spaceId === space.id) }))
    .filter((section) => section.roots.length > 0);
}

/**
 * The top-level pages an article navigates among: its own space's when the site groups pages by space, so the
 * sidebar tree and previous/next stay inside the space, otherwise every top-level page.
 */
export function getKbSiteNavigationRoots(
  index: KbSiteIndex,
  spaceSections: KbSiteSpaceSection[],
  kbPageId: string
): KbSiteNode[] {
  if (spaceSections.length < 2) {
    return index.roots;
  }

  const spaceId = index.byId.get(kbPageId)?.spaceId;
  const section = spaceSections.find((candidate) => candidate.space.id === spaceId);

  return section?.roots ?? index.roots;
}

/** Pages under the given top-level pages in reading order, depth-first. */
export function flattenKbSiteRoots(roots: KbSiteNode[]): KbSiteNode[] {
  return roots.flatMap((root) => [root, ...flattenKbSiteDescendants(root)]);
}

/** A space's page on the help site, such as `/help/s/student-handbook`. */
export function getKbSiteSpacePath(basePath: string, spaceSlug: string): string {
  return `${basePath}/s/${encodeURIComponent(spaceSlug)}`;
}

type KbSiteArticleBlock = { id: string; type: string; data: unknown; content: string | null };

const OUTLINE_MAX_LEVEL = 3;

const PUBLIC_PAGE_LINK_PREFIX = 'href="/kb/';

/**
 * Gives every heading in a page's note blocks its readable anchor as its id, keeping its stable id in
 * `data-toc-id`, and lists the h1–h3 in reading order, so the article, its "On this page" column and links to a
 * section share the same anchors. With `basePath`, links to other help pages point at the site's own address, so
 * opening one keeps the section it links to instead of losing it in the `/kb` redirect.
 */
export function prepareKbSiteArticle<Block extends KbSiteArticleBlock>(blocks: Block[], basePath?: string) {
  const contents = blocks.map((block) => {
    const content = block.content ?? '';

    return basePath ? content.replaceAll(PUBLIC_PAGE_LINK_PREFIX, `href="${basePath}/`) : content;
  });
  const { htmlParts, headings } = applyKbHeadingAnchors(contents);
  const prepared = blocks.map((block, index) => ({ ...block, content: htmlParts[index] }));
  const outline: PageOutlineItem[] = headings
    .filter((heading) => heading.level <= OUTLINE_MAX_LEVEL)
    .map((heading) => ({ id: heading.anchor, title: heading.title, level: heading.level as PageOutlineLevel }));

  return { blocks: prepared, outline };
}

/** What a help-site reader sees of member spaces: which spaces are member-only, and how many pages sign-in unlocks. */
export function getKbSiteMemberAccess(site: {
  readerScope: string;
  hiddenMemberPageCount: number;
  spaces: { id: string; visibility: string }[];
}): { memberSpaceIds: string[]; lockedPageCount: number } {
  if (site.readerScope === 'anonymous') {
    return { memberSpaceIds: [], lockedPageCount: site.hiddenMemberPageCount };
  }

  const memberSpaceIds = site.spaces.filter((space) => space.visibility === 'members').map((space) => space.id);

  return { memberSpaceIds, lockedPageCount: 0 };
}

/** The settings a help site renders: Ask AI shows only while the server has Knowledge Base AI on. */
export function withKbAiAvailability(settings: TKbSiteSettings, kbAiEnabled: boolean): TKbSiteSettings {
  const askAi = settings.features.askAi && kbAiEnabled;

  return { ...settings, features: { ...settings.features, askAi } };
}

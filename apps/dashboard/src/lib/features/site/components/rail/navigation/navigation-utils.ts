import { createNodeId } from '../../../utils/document-commands';
import { ZSiteChrome, type TSiteLink, type TSiteNavItem } from '@cio/utils/validation/site';

export type NavItemKind = TSiteNavItem['kind'];
export type TLabeledLink = { label: string; link: TSiteLink };
export type NavEntry = { id: string; label: string; description?: string; link: TSiteLink };
export type NavMegaColumn = { id: string; heading: string; link?: TSiteLink; items: NavEntry[]; more?: TLabeledLink };
export type DragHandleProps = {
  onmousedown: (event: MouseEvent) => void;
  ontouchstart: () => void;
  onkeydown: (event: KeyboardEvent) => void;
};
export type ChromeIssueCode = 'required' | 'min_items' | 'https' | 'email' | 'invalid';

export const NAV_ITEM_KINDS: readonly NavItemKind[] = ['link', 'dropdown', 'mega'];

export const DROPDOWN_CHILDREN_MAX = 12;
export const MEGA_COLUMNS_MAX = 4;
export const MEGA_ENTRIES_MAX = 8;
export const FOOTER_COLUMNS_MAX = 5;
export const FOOTER_LINKS_MAX = 12;
export const FOOTER_BOTTOM_LINKS_MAX = 8;
export const FOOTER_SOCIALS_MAX = 8;
export const PROFILE_SAME_AS_MAX = 10;

export function createEmptyLink(): TSiteLink {
  return { kind: 'page', value: '' };
}

export function createNavEntry(label: string): NavEntry {
  return { id: createNodeId(), label, link: createEmptyLink() };
}

export function createNavLinkItem(label: string): TSiteNavItem {
  return { id: createNodeId(), kind: 'link', label, link: createEmptyLink() };
}

export function createMegaColumn(heading: string): NavMegaColumn {
  return { id: createNodeId(), heading, items: [] };
}

export function createFooterLink(label: string): { id: string; label: string; link: TSiteLink } {
  return { id: createNodeId(), label, link: createEmptyLink() };
}

export function createFooterColumn(heading: string) {
  return { id: createNodeId(), heading, links: [] };
}

export function emptyToUndefined(value: string): string | undefined {
  return value === '' ? undefined : value;
}

export function moveListItem<TItem>(list: readonly TItem[], fromIndex: number, toIndex: number): TItem[] {
  const next = [...list];

  if (fromIndex === toIndex || fromIndex < 0 || fromIndex >= next.length) return next;

  const targetIndex = Math.min(Math.max(toIndex, 0), next.length - 1);
  const [moved] = next.splice(fromIndex, 1);

  next.splice(targetIndex, 0, moved);

  return next;
}

export function replaceListItem<TItem>(list: readonly TItem[], index: number, item: TItem): TItem[] {
  return list.map((current, currentIndex) => (currentIndex === index ? item : current));
}

export function removeListItem<TItem>(list: readonly TItem[], index: number): TItem[] {
  return list.filter((_, currentIndex) => currentIndex !== index);
}

function entriesFromColumns(columns: readonly NavMegaColumn[]): NavEntry[] {
  return columns.flatMap((column) => column.items);
}

/**
 * Converts a header menu item to another kind while keeping its id and label. Links and entries carry over so
 * switching the kind never loses what the user already typed; what cannot fit the target is dropped.
 */
export function convertNavItemKind(item: TSiteNavItem, kind: NavItemKind): TSiteNavItem {
  if (item.kind === kind) return item;

  const base = { id: item.id, label: item.label };

  if (item.kind === 'link') {
    const entry: NavEntry = { id: createNodeId(), label: item.label, link: item.link };

    if (kind === 'dropdown') return { ...base, kind: 'dropdown', children: [entry] };

    return { ...base, kind: 'mega', columns: [{ id: createNodeId(), heading: item.label, items: [entry] }] };
  }

  if (item.kind === 'dropdown') {
    if (kind === 'link') {
      return { ...base, kind: 'link', link: item.link ?? item.children[0]?.link ?? createEmptyLink() };
    }

    return {
      ...base,
      kind: 'mega',
      columns: [
        { id: createNodeId(), heading: item.label, link: item.link, items: item.children.slice(0, MEGA_ENTRIES_MAX) }
      ]
    };
  }

  const firstEntry = entriesFromColumns(item.columns)[0];
  const firstColumnLink = item.columns[0]?.link;

  if (kind === 'link') {
    return { ...base, kind: 'link', link: firstEntry?.link ?? firstColumnLink ?? createEmptyLink() };
  }

  const children = entriesFromColumns(item.columns).slice(0, DROPDOWN_CHILDREN_MAX);

  return { ...base, kind: 'dropdown', link: firstColumnLink, children };
}

/**
 * Runs the whole chrome through its zod schema and keeps the first problem per field path, as a short code the
 * panel turns into a translated message. Paths look like `header.items.0.link.value`.
 */
export function collectChromeIssues(chrome: unknown): Record<string, ChromeIssueCode> {
  const result = ZSiteChrome.safeParse(chrome);
  const issues: Record<string, ChromeIssueCode> = {};

  if (result.success) return issues;

  for (const issue of result.error.issues) {
    const path = issue.path.join('.');

    if (path in issues) continue;

    issues[path] = toIssueCode(issue);
  }

  return issues;
}

function toIssueCode(issue: { code: string; message: string; origin?: unknown; format?: unknown }): ChromeIssueCode {
  if (issue.code === 'too_small') return issue.origin === 'array' ? 'min_items' : 'required';

  if (issue.code === 'invalid_format' && issue.format === 'email') return 'email';

  if (issue.message.includes('https://')) return 'https';

  if (issue.message.includes('needs a link')) return 'required';

  return 'invalid';
}

/**
 * The issue for a field path, also matching deeper paths so a link field reported at `path.value` or
 * `path.kind` is found by `path`.
 */
export function findChromeIssue(issues: Record<string, ChromeIssueCode>, path: string): ChromeIssueCode | undefined {
  if (path in issues) return issues[path];

  const prefix = path + '.';
  const deeperPath = Object.keys(issues).find((issuePath) => issuePath.startsWith(prefix));

  return deeperPath === undefined ? undefined : issues[deeperPath];
}

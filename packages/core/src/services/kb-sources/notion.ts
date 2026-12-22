import { createThrottledFetch, guardedKbSourceFetch, readJson, readKbSourceDownload, type KbSourceFetch } from './http';
import { escapeHtml, isSafeHref } from './html';
import { NOTION_API_URL, NOTION_VERSION } from './oauth';
import type {
  KbSourceConnector,
  KbSourceContainerInfo,
  KbSourceContentPart,
  KbSourceDownloadResult,
  KbSourceExternalPage,
  KbSourceSession
} from './types';

/** Notion allows about 3 requests per second per connection on most plans; stay just under it. */
const NOTION_MIN_INTERVAL_MS = 400;

export interface NotionRichText {
  plain_text: string;
  href?: string | null;
  annotations?: {
    bold?: boolean;
    italic?: boolean;
    strikethrough?: boolean;
    underline?: boolean;
    code?: boolean;
  };
}

export interface NotionFileObject {
  type?: 'file' | 'external' | 'file_upload';
  file?: { url: string };
  external?: { url: string };
  caption?: NotionRichText[];
  name?: string;
}

export interface NotionBlock {
  id: string;
  type: string;
  has_children?: boolean;
  in_trash?: boolean;
  children?: NotionBlock[];
  [key: string]: unknown;
}

interface NotionParent {
  type: string;
  page_id?: string;
  database_id?: string;
  data_source_id?: string;
  workspace?: boolean;
}

interface NotionSearchResult {
  object: 'page' | 'data_source' | 'database';
  id: string;
  url?: string;
  created_time?: string;
  last_edited_time: string;
  in_trash?: boolean;
  parent: NotionParent;
  database_parent?: NotionParent;
  properties?: Record<string, { type: string; title?: NotionRichText[] }>;
  title?: NotionRichText[];
}

interface NotionList<T> {
  results: T[];
  has_more: boolean;
  next_cursor: string | null;
}

export function notionRichTextToHtml(richText: NotionRichText[] | undefined): string {
  return (richText ?? [])
    .map((item) => {
      let html = escapeHtml(item.plain_text).replace(/\n/g, '<br />');
      const annotations = item.annotations ?? {};
      if (annotations.code) html = `<code>${html}</code>`;
      if (annotations.bold) html = `<strong>${html}</strong>`;
      if (annotations.italic) html = `<em>${html}</em>`;
      if (annotations.strikethrough) html = `<s>${html}</s>`;
      if (annotations.underline) html = `<u>${html}</u>`;
      if (item.href && isSafeHref(item.href)) html = `<a href="${escapeHtml(item.href)}">${html}</a>`;

      return html;
    })
    .join('');
}

function plainText(richText: NotionRichText[] | undefined): string {
  return (richText ?? []).map((item) => item.plain_text).join('');
}

function blockValue<T>(block: NotionBlock): T {
  return (block[block.type] ?? {}) as T;
}

function fileUrl(file: NotionFileObject): string | null {
  return file.file?.url ?? file.external?.url ?? null;
}

const LIST_TAGS: Record<string, 'ul' | 'ol'> = {
  bulleted_list_item: 'ul',
  numbered_list_item: 'ol',
  to_do: 'ul'
};

type Downloader = (url: string, fallbackName: string) => Promise<KbSourceDownloadResult>;

/**
 * Turns a Notion block tree into content parts: runs of text become HTML, images and files become media parts.
 * Child pages and databases are skipped because they sync as their own pages.
 */
export function notionBlocksToParts(blocks: NotionBlock[], download: Downloader): KbSourceContentPart[] {
  const parts: KbSourceContentPart[] = [];
  const nestedMedia: KbSourceContentPart[] = [];
  let html = '';

  const flush = () => {
    if (html.trim()) parts.push({ kind: 'html', html });
    html = '';
  };

  const renderChildren = (children: NotionBlock[] | undefined): string => {
    const nested = notionBlocksToParts(children ?? [], download);

    const nestedHtml = nested.filter((part) => part.kind === 'html').map((part) => part.html);
    nestedMedia.push(...nested.filter((part) => part.kind !== 'html'));

    return nestedHtml.join('');
  };

  const flushNestedMedia = () => {
    if (nestedMedia.length === 0) return;

    flush();
    parts.push(...nestedMedia.splice(0));
  };

  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index]!;
    if (block.in_trash) continue;

    const listTag = LIST_TAGS[block.type];
    if (listTag) {
      const items: string[] = [];
      let cursor = index;
      while (
        cursor < blocks.length &&
        LIST_TAGS[blocks[cursor]!.type] === listTag &&
        blocks[cursor]!.type === block.type
      ) {
        const item = blocks[cursor]!;
        const value = blockValue<{ rich_text?: NotionRichText[]; checked?: boolean }>(item);
        const marker = item.type === 'to_do' ? (value.checked ? '☑ ' : '☐ ') : '';
        items.push(`<li>${marker}${notionRichTextToHtml(value.rich_text)}${renderChildren(item.children)}</li>`);
        cursor += 1;
      }
      html += `<${listTag}>${items.join('')}</${listTag}>`;
      index = cursor - 1;
      flushNestedMedia();
      continue;
    }

    switch (block.type) {
      case 'paragraph': {
        const value = blockValue<{ rich_text?: NotionRichText[] }>(block);
        html += `<p>${notionRichTextToHtml(value.rich_text)}</p>${renderChildren(block.children)}`;
        break;
      }
      case 'heading_1':
      case 'heading_2':
      case 'heading_3':
      case 'heading_4': {
        const level = Math.min(Number(block.type.slice(-1)) + 1, 4);
        const value = blockValue<{ rich_text?: NotionRichText[] }>(block);
        html += `<h${level}>${notionRichTextToHtml(value.rich_text)}</h${level}>${renderChildren(block.children)}`;
        break;
      }
      case 'quote': {
        const value = blockValue<{ rich_text?: NotionRichText[] }>(block);
        html += `<blockquote>${notionRichTextToHtml(value.rich_text)}${renderChildren(block.children)}</blockquote>`;
        break;
      }
      case 'callout': {
        const value = blockValue<{ rich_text?: NotionRichText[]; icon?: { emoji?: string } }>(block);
        const icon = value.icon?.emoji ? `${escapeHtml(value.icon.emoji)} ` : '';
        html += `<blockquote><p>${icon}${notionRichTextToHtml(value.rich_text)}</p>${renderChildren(block.children)}</blockquote>`;
        break;
      }
      case 'toggle': {
        const value = blockValue<{ rich_text?: NotionRichText[] }>(block);
        html += `<p><strong>${notionRichTextToHtml(value.rich_text)}</strong></p>${renderChildren(block.children)}`;
        break;
      }
      case 'code': {
        const value = blockValue<{ rich_text?: NotionRichText[]; language?: string }>(block);
        html += `<pre><code>${escapeHtml(plainText(value.rich_text))}</code></pre>`;
        break;
      }
      case 'divider':
        html += '<hr />';
        break;
      case 'equation': {
        const value = blockValue<{ expression?: string }>(block);
        html += `<p><code>${escapeHtml(value.expression ?? '')}</code></p>`;
        break;
      }
      case 'table': {
        const value = blockValue<{ has_column_header?: boolean }>(block);
        const rows = (block.children ?? []).filter((row) => row.type === 'table_row');
        const rendered = rows.map((row, rowIndex) => {
          const cells = blockValue<{ cells?: NotionRichText[][] }>(row).cells ?? [];
          const tag = value.has_column_header && rowIndex === 0 ? 'th' : 'td';

          return `<tr>${cells.map((cell) => `<${tag}>${notionRichTextToHtml(cell)}</${tag}>`).join('')}</tr>`;
        });
        html += `<table><tbody>${rendered.join('')}</tbody></table>`;
        break;
      }
      case 'column_list':
      case 'column':
      case 'synced_block':
        html += renderChildren(block.children);
        break;
      case 'image': {
        const value = blockValue<NotionFileObject>(block);
        const url = fileUrl(value);
        if (!url) break;

        flush();
        const alt = plainText(value.caption);
        const revision = String(block.last_edited_time ?? '');
        parts.push({ kind: 'image', ref: block.id, revision, alt, download: () => download(url, `${block.id}`) });
        break;
      }
      case 'file':
      case 'pdf': {
        const value = blockValue<NotionFileObject>(block);
        const url = fileUrl(value);
        if (!url) break;

        flush();
        const name = value.name || plainText(value.caption) || (block.type === 'pdf' ? 'document.pdf' : 'file');
        const revision = String(block.last_edited_time ?? '');
        parts.push({ kind: 'file', ref: block.id, revision, name, download: () => download(url, name) });
        break;
      }
      case 'bookmark':
      case 'embed':
      case 'link_preview':
      case 'video':
      case 'audio': {
        const value = blockValue<NotionFileObject & { url?: string }>(block);
        const url = value.url ?? fileUrl(value);
        if (url && isSafeHref(url)) {
          const label = plainText(value.caption) || url;
          html += `<p><a href="${escapeHtml(url)}">${escapeHtml(label)}</a></p>`;
        }
        break;
      }
      case 'child_page':
      case 'child_database':
      case 'table_of_contents':
      case 'breadcrumb':
      case 'unsupported':
        break;
      default: {
        const value = blockValue<{ rich_text?: NotionRichText[] }>(block);
        if (value.rich_text) html += `<p>${notionRichTextToHtml(value.rich_text)}</p>`;
      }
    }

    flushNestedMedia();
  }

  flush();

  return parts;
}

function pageTitle(result: NotionSearchResult): string {
  const titleProperty = Object.values(result.properties ?? {}).find((property) => property.type === 'title');
  const title = plainText(titleProperty?.title ?? result.title);

  return title.trim() || 'Untitled';
}

/**
 * Resolves each search result's parent to another accessible page, passing through databases and data sources.
 */
export function buildNotionPageTree(results: NotionSearchResult[]) {
  const pages = results.filter((result) => result.object === 'page' && !result.in_trash);
  const pageIds = new Set(pages.map((page) => page.id));
  const dataSourcePageParent = new Map<string, string | null>();
  for (const result of results) {
    if (result.object !== 'data_source') continue;

    const parent = result.database_parent;
    dataSourcePageParent.set(result.id, parent?.type === 'page_id' ? (parent.page_id ?? null) : null);
  }

  const parentOf = new Map<string, string | null>();
  for (const page of pages) {
    let parentId: string | null = null;
    if (page.parent.type === 'page_id') parentId = page.parent.page_id ?? null;
    if (page.parent.type === 'data_source_id')
      parentId = dataSourcePageParent.get(page.parent.data_source_id ?? '') ?? null;
    if (page.parent.type === 'database_id') {
      const viaDatabase = results.find(
        (result) => result.object === 'data_source' && result.parent.database_id === page.parent.database_id
      );
      parentId = viaDatabase ? (dataSourcePageParent.get(viaDatabase.id) ?? null) : null;
    }
    parentOf.set(page.id, parentId && pageIds.has(parentId) ? parentId : null);
  }

  const rootOf = (pageId: string): string => {
    let current = pageId;
    const seen = new Set<string>();
    while (parentOf.get(current) && !seen.has(current)) {
      seen.add(current);
      current = parentOf.get(current)!;
    }

    return current;
  };

  const sorted = [...pages].sort((left, right) =>
    (left.created_time ?? left.last_edited_time).localeCompare(right.created_time ?? right.last_edited_time)
  );

  return sorted.map(
    (page, position): KbSourceExternalPage => ({
      externalId: page.id,
      containerExternalId: rootOf(page.id),
      parentExternalId: parentOf.get(page.id) ?? null,
      title: pageTitle(page),
      url: page.url ?? null,
      version: page.last_edited_time,
      position
    })
  );
}

export function createNotionConnector(session: KbSourceSession, fetchImpl?: KbSourceFetch): KbSourceConnector {
  const throttled = createThrottledFetch({ fetchImpl, minIntervalMs: NOTION_MIN_INTERVAL_MS });
  const publicFetch = fetchImpl ?? guardedKbSourceFetch;
  let cachedPages: KbSourceExternalPage[] | null = null;

  const call = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
    const send = (token: string) =>
      throttled(`${NOTION_API_URL}${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${token}`,
          'Notion-Version': NOTION_VERSION,
          'Content-Type': 'application/json',
          ...(init.headers ?? {})
        }
      });

    let response = await send(await session.accessToken());
    if (response.status === 401) response = await send(await session.refresh());

    return readJson<T>(response, `Notion ${path.split('?')[0]}`);
  };

  const loadPages = async () => {
    if (cachedPages) return cachedPages;

    const results: NotionSearchResult[] = [];
    let cursor: string | null = null;
    do {
      const body: Record<string, unknown> = { page_size: 100 };
      if (cursor) body.start_cursor = cursor;
      const page: NotionList<NotionSearchResult> = await call('/search', {
        method: 'POST',
        body: JSON.stringify(body)
      });
      results.push(...page.results);
      cursor = page.has_more ? page.next_cursor : null;
    } while (cursor);

    cachedPages = buildNotionPageTree(results);

    return cachedPages;
  };

  const loadChildren = async (blockId: string, depth: number): Promise<NotionBlock[]> => {
    const blocks: NotionBlock[] = [];
    let cursor: string | null = null;
    do {
      const query = new URLSearchParams({ page_size: '100' });
      if (cursor) query.set('start_cursor', cursor);
      const page: NotionList<NotionBlock> = await call(`/blocks/${blockId}/children?${query.toString()}`);
      blocks.push(...page.results);
      cursor = page.has_more ? page.next_cursor : null;
    } while (cursor);

    for (const block of blocks) {
      const isChildPage = block.type === 'child_page' || block.type === 'child_database';
      if (block.has_children && !isChildPage && depth < 6) {
        block.children = await loadChildren(block.id, depth + 1);
      }
    }

    return blocks;
  };

  const download: Downloader = async (url, fallbackName) => {
    const response = await publicFetch(url);
    const urlName = decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '');

    return readKbSourceDownload(response, urlName || fallbackName);
  };

  return {
    provider: 'notion',
    async listContainers(): Promise<KbSourceContainerInfo[]> {
      const pages = await loadPages();
      const counts = new Map<string, number>();
      for (const page of pages) counts.set(page.containerExternalId, (counts.get(page.containerExternalId) ?? 0) + 1);

      return pages
        .filter((page) => page.parentExternalId === null)
        .map((page) => ({
          externalId: page.externalId,
          name: page.title,
          url: page.url,
          pageCount: counts.get(page.externalId) ?? 1
        }));
    },
    async listPages(containerExternalIds) {
      const wanted = new Set(containerExternalIds);

      return (await loadPages()).filter((page) => wanted.has(page.containerExternalId));
    },
    async isRestricted() {
      return false;
    },
    async fetchContent(page) {
      const blocks = await loadChildren(page.externalId, 0);

      return notionBlocksToParts(blocks, download);
    }
  };
}

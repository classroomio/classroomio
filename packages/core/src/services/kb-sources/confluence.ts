import { createThrottledFetch, guardedKbSourceFetch, readJson, readKbSourceDownload, type KbSourceFetch } from './http';
import { escapeHtml, isSafeHref } from './html';
import { ATLASSIAN_API_URL } from './oauth';
import type {
  KbSourceConnector,
  KbSourceContainerInfo,
  KbSourceContentPart,
  KbSourceDownloadResult,
  KbSourceExternalPage,
  KbSourceSession
} from './types';

/** Points-based quota is hourly; a steady 5 requests per second stays well inside it for one source. */
const CONFLUENCE_MIN_INTERVAL_MS = 200;
const PAGE_LIMIT = 250;

interface ConfluenceList<T> {
  results: T[];
  _links?: { next?: string };
}

interface ConfluenceSpace {
  id: string;
  key: string;
  name: string;
  _links?: { webui?: string };
}

interface ConfluencePage {
  id: string;
  title: string;
  spaceId: string;
  parentId?: string | null;
  parentType?: string | null;
  position?: number | null;
  status?: string;
  version?: { number?: number };
  body?: { storage?: { value?: string } };
  _links?: { webui?: string };
}

interface ConfluenceAttachment {
  id: string;
  title: string;
  mediaType?: string;
  fileSize?: number;
  downloadLink?: string;
}

interface ConfluenceRestrictionSet {
  user?: { size?: number; results?: unknown[] };
  group?: { size?: number; results?: unknown[] };
}

type AttachmentLookup = (fileName: string) => Promise<KbSourceDownloadResult>;
type UrlDownload = (url: string) => Promise<KbSourceDownloadResult>;

const MEDIA_MARKER = /\u0000(\d+)\u0000/;

function readAttribute(tag: string, name: string): string | null {
  const match = new RegExp(`${name}="([^"]*)"`, 'i').exec(tag);

  return match ? decodeEntities(match[1]!) : null;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/**
 * Converts Confluence storage format (XHTML with `ac:` macros) into content parts.
 * Images and attached files become media parts; panels become quotes; code macros keep their text;
 * other macros keep their body text so nothing written is lost.
 */
export function confluenceStorageToParts(
  storage: string,
  downloads: { attachment: AttachmentLookup; url: UrlDownload },
  revision = ''
): KbSourceContentPart[] {
  const media: KbSourceContentPart[] = [];
  const addMedia = (part: KbSourceContentPart) => {
    media.push(part);

    return `\u0000${media.length - 1}\u0000`;
  };

  let html = storage;

  html = html.replace(
    /<ac:structured-macro[^>]*ac:name="code"[^>]*>[\s\S]*?<ac:plain-text-body><!\[CDATA\[([\s\S]*?)\]\]><\/ac:plain-text-body>[\s\S]*?<\/ac:structured-macro>/g,
    (_match, code: string) => `<pre><code>${escapeHtml(code)}</code></pre>`
  );

  html = html.replace(/<ac:image([^>]*)>([\s\S]*?)<\/ac:image>/g, (_match, attributes: string, inner: string) => {
    const alt = readAttribute(attributes, 'ac:alt') ?? readAttribute(attributes, 'ac:title') ?? '';
    const fileName = /<ri:attachment[^>]*>/.exec(inner)?.[0];
    if (fileName) {
      const name = readAttribute(fileName, 'ri:filename') ?? 'image';

      return addMedia({
        kind: 'image',
        ref: `attachment:${name}`,
        revision,
        alt,
        download: () => downloads.attachment(name)
      });
    }

    const urlTag = /<ri:url[^>]*>/.exec(inner)?.[0];
    const url = urlTag ? readAttribute(urlTag, 'ri:value') : null;
    if (url && isSafeHref(url)) {
      return addMedia({ kind: 'image', ref: `url:${url}`, revision, alt, download: () => downloads.url(url) });
    }

    return '';
  });

  html = html.replace(
    /<ac:structured-macro[^>]*ac:name="(?:view-file|viewpdf|view-pdf)"[^>]*>([\s\S]*?)<\/ac:structured-macro>/g,
    (match, inner: string) => {
      const attachment = /<ri:attachment[^>]*>/.exec(inner)?.[0];
      const name = attachment ? readAttribute(attachment, 'ri:filename') : null;
      if (!name) return '';

      return addMedia({
        kind: 'file',
        ref: `attachment:${name}`,
        revision,
        name,
        download: () => downloads.attachment(name)
      });
    }
  );

  html = html.replace(/<ac:link[^>]*>([\s\S]*?)<\/ac:link>/g, (_match, inner: string) => {
    const label =
      /<ac:plain-text-link-body><!\[CDATA\[([\s\S]*?)\]\]><\/ac:plain-text-link-body>/.exec(inner)?.[1] ??
      /<ac:link-body>([\s\S]*?)<\/ac:link-body>/.exec(inner)?.[1];
    const page = /<ri:page[^>]*>/.exec(inner)?.[0];
    const attachment = /<ri:attachment[^>]*>/.exec(inner)?.[0];
    const target =
      (page && readAttribute(page, 'ri:content-title')) ||
      (attachment && readAttribute(attachment, 'ri:filename')) ||
      '';

    return label ? label : escapeHtml(target);
  });

  html = html.replace(
    /<ac:structured-macro[^>]*ac:name="(info|note|warning|tip|panel)"[^>]*>([\s\S]*?)<\/ac:structured-macro>/g,
    (_match, _name: string, inner: string) => {
      const title = /<ac:parameter ac:name="title">([\s\S]*?)<\/ac:parameter>/.exec(inner)?.[1];
      const body = /<ac:rich-text-body>([\s\S]*?)<\/ac:rich-text-body>/.exec(inner)?.[1] ?? '';
      const heading = title ? `<p><strong>${title}</strong></p>` : '';

      return `<blockquote>${heading}${body}</blockquote>`;
    }
  );

  html = html.replace(/<ac:task-list>([\s\S]*?)<\/ac:task-list>/g, (_match, inner: string) => {
    const items = [...inner.matchAll(/<ac:task>([\s\S]*?)<\/ac:task>/g)].map(([, task]) => {
      const done = /<ac:task-status>complete<\/ac:task-status>/.test(task!);
      const body = /<ac:task-body>([\s\S]*?)<\/ac:task-body>/.exec(task!)?.[1] ?? '';

      return `<li>${done ? '☑' : '☐'} ${body}</li>`;
    });

    return `<ul>${items.join('')}</ul>`;
  });

  html = html
    .replace(/<ac:parameter[^>]*>[\s\S]*?<\/ac:parameter>/g, '')
    .replace(
      /<ac:plain-text-body><!\[CDATA\[([\s\S]*?)\]\]><\/ac:plain-text-body>/g,
      (_match, text: string) => `<pre>${escapeHtml(text)}</pre>`
    )
    .replace(/<\/?(ac|ri):[^>]*>/g, '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_match, text: string) => escapeHtml(text));

  const parts: KbSourceContentPart[] = [];
  const segments = html.split(MEDIA_MARKER);
  segments.forEach((segment, index) => {
    if (index % 2 === 1) {
      parts.push(media[Number(segment)]!);
      return;
    }

    if (segment.replace(/<[^>]*>/g, '').trim() || /<(hr|table|img)\b/i.test(segment)) {
      parts.push({ kind: 'html', html: segment });
    }
  });

  return parts;
}

export function isConfluenceRestricted(response: unknown): boolean {
  const record = (response ?? {}) as {
    restrictions?: ConfluenceRestrictionSet;
    read?: { restrictions?: ConfluenceRestrictionSet };
  };
  const restrictions = record.restrictions ?? record.read?.restrictions;
  if (!restrictions) return false;

  const size = (set?: { size?: number; results?: unknown[] }) => set?.size ?? set?.results?.length ?? 0;

  return size(restrictions.user) > 0 || size(restrictions.group) > 0;
}

export function createConfluenceConnector(
  session: KbSourceSession,
  site: { cloudId: string; siteUrl: string | null },
  fetchImpl?: KbSourceFetch
): KbSourceConnector {
  const throttled = createThrottledFetch({ fetchImpl, minIntervalMs: CONFLUENCE_MIN_INTERVAL_MS });
  const publicFetch = fetchImpl ?? guardedKbSourceFetch;
  const apiRoot = `${ATLASSIAN_API_URL}/ex/confluence/${site.cloudId}`;
  const wikiBase = `${apiRoot}/wiki`;
  const siteWiki = site.siteUrl ? `${site.siteUrl.replace(/\/$/, '')}/wiki` : null;
  const bodies = new Map<string, string>();

  const send = async (url: string) => {
    const request = (token: string) =>
      throttled(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
    let response = await request(await session.accessToken());
    if (response.status === 401) response = await request(await session.refresh());

    return response;
  };

  const call = async <T>(path: string): Promise<T> =>
    readJson<T>(await send(`${wikiBase}${path}`), `Confluence ${path.split('?')[0]}`);

  const listAll = async <T>(path: string): Promise<T[]> => {
    const results: T[] = [];
    let next: string | null = `${wikiBase}${path}`;
    while (next) {
      const page: ConfluenceList<T> = await readJson<ConfluenceList<T>>(await send(next), 'Confluence list');
      results.push(...page.results);
      const link = page._links?.next;
      next = link
        ? link.startsWith('http')
          ? link
          : `${apiRoot}${link.startsWith('/wiki') ? '' : '/wiki'}${link}`
        : null;
    }

    return results;
  };

  const downloadUrl = async (
    url: string,
    authorized: boolean,
    fallbackName: string
  ): Promise<KbSourceDownloadResult> => {
    const response = authorized ? await send(url) : await publicFetch(url);

    return readKbSourceDownload(response, fallbackName);
  };

  return {
    provider: 'confluence',
    async listContainers(): Promise<KbSourceContainerInfo[]> {
      const spaces = await listAll<ConfluenceSpace>(`/api/v2/spaces?limit=${PAGE_LIMIT}&status=current`);
      const containers: KbSourceContainerInfo[] = [];
      for (const space of spaces) {
        const pages = await listAll<{ id: string }>(
          `/api/v2/spaces/${space.id}/pages?limit=${PAGE_LIMIT}&status=current`
        );
        containers.push({
          externalId: space.id,
          name: space.name,
          url: siteWiki && space._links?.webui ? `${siteWiki}${space._links.webui}` : null,
          pageCount: pages.length
        });
      }

      return containers;
    },
    async listPages(containerExternalIds) {
      const pages: KbSourceExternalPage[] = [];
      for (const spaceId of containerExternalIds) {
        const rows = await listAll<ConfluencePage>(
          `/api/v2/spaces/${spaceId}/pages?limit=${PAGE_LIMIT}&status=current&body-format=storage`
        );
        const ids = new Set(rows.map((row) => row.id));
        for (const row of rows) {
          bodies.set(row.id, row.body?.storage?.value ?? '');
          const parentId = row.parentType === 'page' && row.parentId && ids.has(row.parentId) ? row.parentId : null;
          pages.push({
            externalId: row.id,
            containerExternalId: spaceId,
            parentExternalId: parentId,
            title: row.title || 'Untitled',
            url: siteWiki && row._links?.webui ? `${siteWiki}${row._links.webui}` : null,
            version: String(row.version?.number ?? 0),
            position: row.position ?? 0
          });
        }
      }

      return pages;
    },
    async isRestricted(page) {
      const response = await call<unknown>(`/rest/api/content/${page.externalId}/restriction/byOperation/read`);

      return isConfluenceRestricted(response);
    },
    async fetchContent(page) {
      let storage = bodies.get(page.externalId);
      if (storage === undefined) {
        const row = await call<ConfluencePage>(`/api/v2/pages/${page.externalId}?body-format=storage`);
        storage = row.body?.storage?.value ?? '';
      }

      let attachments: ConfluenceAttachment[] | null = null;
      const attachment: AttachmentLookup = async (fileName) => {
        attachments ??= await listAll<ConfluenceAttachment>(
          `/api/v2/pages/${page.externalId}/attachments?limit=${PAGE_LIMIT}`
        );
        const match = attachments.find((item) => item.title === fileName);
        if (!match?.downloadLink) return null;

        return downloadUrl(`${wikiBase}${match.downloadLink}`, true, fileName);
      };

      const downloads = {
        attachment,
        url: (url: string) => downloadUrl(url, false, url.split('/').pop() ?? 'image')
      };

      return confluenceStorageToParts(storage, downloads, page.version);
    }
  };
}

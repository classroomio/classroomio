import type { Fetcher } from '../fetch/types';
import type { PageFailure } from './types';

export interface SitemapReadOptions {
  fetcher: Fetcher;
  maxUrls?: number;
  maxFiles?: number;
  /** Skip child sitemaps of an index, e.g. other locales. */
  includeChild?: (childSitemapUrl: string) => boolean;
}

export interface SitemapRead {
  urls: string[];
  failures: PageFailure[];
  /** A file or URL limit left listed sitemaps or pages unread, so `urls` is not the whole inventory. */
  capped: boolean;
}

const LOC = /<(?:[\w.-]+:)?loc>\s*(?:<!\[CDATA\[\s*([\s\S]*?)\s*\]\]>|([^<]+?))\s*<\/(?:[\w.-]+:)?loc>/gi;
const XML_COMMENT = /<!--[\s\S]*?-->/g;
const XML_REFERENCE = /&(?:#x([0-9a-fA-F]+)|#(\d+)|(amp|lt|gt|quot|apos));/g;
const NAMED_XML_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeXml(text: string): string {
  return text.replace(XML_REFERENCE, (reference, hex?: string, decimal?: string, name?: string) => {
    if (name) return NAMED_XML_ENTITIES[name];

    const codePoint = hex ? parseInt(hex, 16) : Number(decimal);

    return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : reference;
  });
}

const ROOT_ELEMENT = /<(?:[\w.-]+:)?(sitemapindex|urlset)\b/i;

export function parseSitemap(xml: string): { kind: 'index' | 'urlset' | 'unknown'; locations: string[] } {
  const uncommented = xml.replace(XML_COMMENT, '');
  const root = uncommented.slice(0, 4096).match(ROOT_ELEMENT)?.[1]?.toLowerCase();
  const kind = root === 'sitemapindex' ? 'index' : root === 'urlset' ? 'urlset' : 'unknown';
  const locations = [...uncommented.matchAll(LOC)].map(([, cdata, text]) => cdata ?? decodeXml(text));

  return { kind, locations };
}

/** Every page URL listed in a sitemap, following sitemap indexes. Unreadable or gzipped files are recorded as failures. */
export async function readSitemapUrls(sitemapUrl: string, options: SitemapReadOptions): Promise<SitemapRead> {
  const maxUrls = options.maxUrls ?? 50_000;
  const maxFiles = options.maxFiles ?? 50;
  const urls = new Set<string>();
  const failures: PageFailure[] = [];
  const queue = [sitemapUrl];
  const seen = new Set<string>();
  let droppedUrls = false;

  while (queue.length && seen.size < maxFiles && urls.size < maxUrls) {
    const current = queue.shift()!;
    if (seen.has(current)) continue;
    seen.add(current);

    if (/\.gz($|\?)/i.test(current)) {
      failures.push({ url: current, reason: 'gzipped-sitemap' });
      continue;
    }

    try {
      const response = await options.fetcher.get(current, {
        accept: 'application/xml,text/xml',
        maxBytes: 50 * 1024 * 1024
      });
      if (response.status !== 200) {
        failures.push({ url: current, reason: `status-${response.status}` });
        continue;
      }
      if (response.truncated) failures.push({ url: current, reason: 'truncated-sitemap' });

      const sitemap = parseSitemap(response.body);
      if (sitemap.kind === 'unknown') {
        failures.push({ url: current, reason: 'unreadable-sitemap' });
        continue;
      }
      if (sitemap.kind === 'index') {
        queue.push(...sitemap.locations.filter((child) => options.includeChild?.(child) ?? true));
        continue;
      }

      for (const location of sitemap.locations) {
        if (urls.size >= maxUrls && !urls.has(location)) {
          droppedUrls = true;
          break;
        }

        urls.add(location);
      }
    } catch (error) {
      failures.push({ url: current, reason: String(error) });
    }
  }

  const unreadFiles = queue.some((url) => !seen.has(url));

  return { urls: [...urls], failures, capped: droppedUrls || unreadFiles };
}

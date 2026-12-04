import { describe, expect, it } from 'vitest';
import type { FetchResponse, Fetcher } from '../fetch/types';
import { parseSitemap, readSitemapUrls } from './sitemap';
import { arrangePages, assessCompleteness, layoutTree, type PageFailure, type TreeEntry } from './types';

function xmlFetcher(routes: Record<string, string>): Fetcher {
  return {
    async get(url): Promise<FetchResponse> {
      const body = routes[url];

      return {
        url,
        status: body === undefined ? 404 : 200,
        body: body ?? '',
        headers: { 'content-type': 'application/xml' },
        redirects: [],
        truncated: false
      };
    }
  };
}

function urlset(urls: string[]): string {
  return `<?xml version="1.0"?><urlset>${urls.map((url) => `<url><loc>${url}</loc></url>`).join('')}</urlset>`;
}

function entry(id: string, title: string, parentId: string | null, position: number | null, text?: string): TreeEntry {
  return {
    id,
    url: `https://acme.com/${id}`,
    title,
    kind: text === undefined ? 'group' : 'page',
    summary: null,
    labels: [],
    parentId,
    position,
    updatedAt: null,
    locale: null,
    content: text ? { format: 'html', text } : null
  };
}

describe('sitemaps', () => {
  it('follows sitemap indexes and skips children the caller excludes', async () => {
    const fetcher = xmlFetcher({
      'https://x.com/sitemap.xml':
        '<sitemapindex><sitemap><loc>https://x.com/en.xml</loc></sitemap><sitemap><loc>https://x.com/fr.xml</loc></sitemap></sitemapindex>',
      'https://x.com/en.xml': urlset(['https://x.com/en/a', 'https://x.com/en/b?x=1&amp;y=2']),
      'https://x.com/fr.xml': urlset(['https://x.com/fr/a'])
    });

    const result = await readSitemapUrls('https://x.com/sitemap.xml', {
      fetcher,
      includeChild: (child) => !child.endsWith('/fr.xml')
    });

    expect(result.urls).toEqual(['https://x.com/en/a', 'https://x.com/en/b?x=1&y=2']);
    expect(parseSitemap('<urlset><url><loc><![CDATA[https://x.com/c]]></loc></url></urlset>').locations).toEqual([
      'https://x.com/c'
    ]);
  });
});

describe('page trees', () => {
  it('lays pages out parents first, siblings by position, and records pages without content', () => {
    const failures: PageFailure[] = [];
    const { pages, readCount } = arrangePages(
      [
        entry('reports', 'Reports', 'home', 2),
        entry('home', 'Home', null, 0),
        entry('dashboards', 'Dashboards', 'home', 1),
        entry('custom', 'Custom dashboards', 'dashboards', 0, '<p>Custom</p>'),
        entry('schedules', 'Schedules', 'reports', 0, '<p>Schedules</p>'),
        { ...entry('empty', 'Empty', 'reports', 1, ''), kind: 'page' }
      ],
      failures
    );

    expect(pages.map((page) => `${'  '.repeat(page.depth)}${page.title}`)).toEqual([
      'Home',
      '  Dashboards',
      '    Custom dashboards',
      '  Reports',
      '    Schedules',
      '    Empty'
    ]);
    expect(pages.find((page) => page.id === 'schedules')?.path).toEqual(['Home', 'Reports']);
    expect(readCount).toBe(2);
    expect(failures).toEqual([{ id: 'empty', url: 'https://acme.com/empty', reason: 'body-missing' }]);
  });

  it('places a page whose parent is missing at the root, without keeping the missing parent', () => {
    const failures: PageFailure[] = [];
    const { pages } = arrangePages(
      [entry('home', 'Home', null, 0), entry('install', 'Install', 'gone', 0, '<p>Install</p>')],
      failures
    );

    expect(pages.map((page) => [page.title, page.parentId, page.depth])).toEqual([
      ['Home', null, 0],
      ['Install', null, 0]
    ]);
    expect(failures).toEqual([]);
  });

  it('keeps nodes caught in a parent cycle instead of dropping them', () => {
    const layout = layoutTree([
      { id: 'a', parentId: 'b', position: 1, title: 'A' },
      { id: 'b', parentId: 'a', position: 2, title: 'B' }
    ]);

    expect(layout.size).toBe(2);
  });

  it('passes completeness at 98% of the declared inventory', () => {
    expect(assessCompleteness(98, 100, 'sitemap').status).toBe('complete');
    expect(assessCompleteness(97, 100, 'sitemap').status).toBe('partial');
    expect(assessCompleteness(10, null, null).status).toBe('unverified');
  });
});

describe('parseSitemap', () => {
  it('decodes character references once and keeps CDATA as written', () => {
    const xml = [
      '<urlset>',
      '<url><loc>https://x.com/a?b=1&#38;c=2&amp;d=&#x33;</loc></url>',
      '<url><loc>https://x.com/e?q=&amp;lt;</loc></url>',
      '<url><loc><![CDATA[https://x.com/f?g=1&amp;h=2]]></loc></url>',
      '<url><loc><![CDATA[https://x.com/g?filter[lang]=en&view=all]]></loc></url>',
      '</urlset>'
    ].join('');

    expect(parseSitemap(xml).locations).toEqual([
      'https://x.com/a?b=1&c=2&d=3',
      'https://x.com/e?q=&lt;',
      'https://x.com/f?g=1&amp;h=2',
      'https://x.com/g?filter[lang]=en&view=all'
    ]);
  });

  it('reads locations under a namespace prefix', () => {
    const xml =
      '<sm:urlset xmlns:sm="http://www.sitemaps.org/schemas/sitemap/0.9"><sm:url><sm:loc>https://x.com/n</sm:loc></sm:url><sm:url><sm:loc><![CDATA[https://x.com/c]]></sm:loc></sm:url></sm:urlset>';

    expect(parseSitemap(xml)).toEqual({ kind: 'urlset', locations: ['https://x.com/n', 'https://x.com/c'] });
  });

  it('ignores locations inside comments', () => {
    const xml =
      '<urlset><!-- example: <url><loc>https://x.com/example</loc></url> --><url><loc>https://x.com/real</loc></url></urlset>';

    expect(parseSitemap(xml).locations).toEqual(['https://x.com/real']);
  });

  it('reads the root element after comments, so a comment that names an index does not make one', () => {
    const xml =
      '<?xml version="1.0"?><!-- was a <sitemapindex> --><urlset><url><loc>https://x.com/a</loc></url></urlset>';

    expect(parseSitemap(xml).kind).toBe('urlset');
  });
});

describe('readSitemapUrls', () => {
  it('reports a sitemap cut off at the byte limit, and keeps the locations read before the cut', async () => {
    const fetcher: Fetcher = {
      get: async (url): Promise<FetchResponse> => ({
        url,
        status: 200,
        headers: {},
        body: '<urlset><url><loc>https://x.com/a</loc></url><url><loc>https://x.c',
        redirects: [],
        truncated: true
      })
    };

    const result = await readSitemapUrls('https://x.com/sitemap.xml', { fetcher });

    expect(result.urls).toEqual(['https://x.com/a']);
    expect(result.failures).toEqual([{ url: 'https://x.com/sitemap.xml', reason: 'truncated-sitemap' }]);
  });

  const files: Record<string, string> = {
    'https://x.com/index.xml': `<sitemapindex>${['a', 'b', 'c'].map((name) => `<sitemap><loc>https://x.com/${name}.xml</loc></sitemap>`).join('')}</sitemapindex>`,
    'https://x.com/a.xml':
      '<urlset><url><loc>https://x.com/1</loc></url><url><loc>https://x.com/2</loc></url></urlset>',
    'https://x.com/b.xml': '<urlset><url><loc>https://x.com/3</loc></url></urlset>',
    'https://x.com/c.xml': '<urlset><url><loc>https://x.com/4</loc></url></urlset>'
  };
  const sitemapFetcher: Fetcher = {
    get: async (url): Promise<FetchResponse> => ({
      url,
      status: 200,
      headers: {},
      body: files[url] ?? '',
      redirects: [],
      truncated: false
    })
  };

  it('reports a file that is not a sitemap as unreadable, and reads no pages from it', async () => {
    const fetcher: Fetcher = {
      get: async (url): Promise<FetchResponse> => ({
        url,
        status: 200,
        headers: { 'content-type': 'text/html' },
        body: '<html><body><a href="/docs">Docs</a></body></html>',
        redirects: [],
        truncated: false
      })
    };

    const result = await readSitemapUrls('https://x.com/sitemap.xml', { fetcher });

    expect(result.urls).toEqual([]);
    expect(result.failures).toEqual([{ url: 'https://x.com/sitemap.xml', reason: 'unreadable-sitemap' }]);
  });

  it('says when the file limit leaves child sitemaps unread', async () => {
    const capped = await readSitemapUrls('https://x.com/index.xml', { fetcher: sitemapFetcher, maxFiles: 3 });
    const whole = await readSitemapUrls('https://x.com/index.xml', { fetcher: sitemapFetcher, maxFiles: 4 });

    expect(capped.capped).toBe(true);
    expect(whole).toMatchObject({
      capped: false,
      urls: ['https://x.com/1', 'https://x.com/2', 'https://x.com/3', 'https://x.com/4']
    });
  });

  it('says when the URL limit drops listed pages, but not when the limit is met exactly', async () => {
    const capped = await readSitemapUrls('https://x.com/a.xml', { fetcher: sitemapFetcher, maxUrls: 1 });
    const exact = await readSitemapUrls('https://x.com/a.xml', { fetcher: sitemapFetcher, maxUrls: 2 });

    expect(capped).toMatchObject({ capped: true, urls: ['https://x.com/1'] });
    expect(exact).toMatchObject({ capped: false, urls: ['https://x.com/1', 'https://x.com/2'] });
  });
});

import { describe, expect, it, vi } from 'vitest';

import type { DiscoveredSource, DiscoveryFetcher } from '../discover/discover';
import { PoliteFetcher } from '../fetch/polite-fetcher';
import { ALLOW_ALL_ROBOTS, type RobotsRules } from '../fetch/robots';
import { FetchError, type FetchResponse, type Fetcher } from '../fetch/types';
import { readSource, RECENT_RESPONSES_MAX_CHARS, withRecentResponses, type ReadSourceOptions } from './read-source';
import type { PageRenderer } from './types';

interface Route {
  status?: number;
  body?: string;
  contentType?: string;
  redirectTo?: string;
}

const FILLER = 'Every step is explained so that a new administrator can follow along without help. '.repeat(4);

function article(title: string, extra = '', mention = 'Acme'): string {
  return `<html lang="en"><head><title>${title} | Acme Docs</title></head><body><main><h1>${title}</h1><p>${title} in ${mention}: ${FILLER}</p>${extra}</main></body></html>`;
}

function site(
  routes: Record<string, Route>,
  robots: Partial<RobotsRules> = {}
): DiscoveryFetcher & { requested: string[] } {
  const requested: string[] = [];
  const rules = { ...ALLOW_ALL_ROBOTS, ...robots };

  return {
    requested,
    async get(url, options) {
      requested.push(`${options?.accept === 'text/markdown' ? 'md ' : ''}${url}`);
      if (!rules.isAllowed(url)) throw new FetchError('robots-disallowed', url);

      const redirects: string[] = [];
      let current = url;
      let route = routes[current];
      while (route?.redirectTo) {
        redirects.push(current);
        current = route.redirectTo;
        route = routes[current];
      }

      const wantsMarkdown = options?.accept === 'text/markdown';
      const isMarkdown = route?.contentType?.includes('markdown');
      if (!route || (wantsMarkdown && !isMarkdown && current.endsWith('.md'))) {
        return response(current, 404, 'Not found', 'text/html', redirects);
      }
      if (!wantsMarkdown && isMarkdown && !current.endsWith('.md')) {
        return response(current, route.status ?? 200, route.body ?? '', 'text/html', redirects);
      }

      return response(current, route.status ?? 200, route.body ?? '', route.contentType ?? 'text/html', redirects);
    },
    async robots() {
      return rules;
    }
  };
}

function response(url: string, status: number, body: string, contentType: string, redirects: string[]): FetchResponse {
  return { url, status, body, headers: { 'content-type': contentType }, redirects, truncated: false };
}

function source(url: string, overrides: Partial<DiscoveredSource> = {}): DiscoveredSource {
  return {
    kind: 'docs',
    url,
    title: 'Acme Docs',
    foundVia: 'site-link',
    foundAt: url,
    redirectChain: [url],
    ownership: 'own',
    evidence: 'linked-from-site',
    access: 'open',
    llmsTxtUrl: null,
    sitemapUrls: [],
    ...overrides
  };
}

function options(
  fetcher: DiscoveryFetcher,
  discovered: DiscoveredSource,
  extra: Partial<ReadSourceOptions> = {}
): ReadSourceOptions {
  return { fetcher, source: discovered, brandDomain: 'acme.com', preferredLocale: 'en', maxPages: 500, ...extra };
}

function outline(result: Awaited<ReturnType<typeof readSource>>): string[] {
  return result.tree.pages.map((page) => `${'  '.repeat(page.depth)}${page.title}`);
}

function urlset(urls: string[]): string {
  return `<urlset>${urls.map((url) => `<url><loc>${url}</loc></url>`).join('')}</urlset>`;
}

describe('readSource', () => {
  it('reads a plain site from its sitemap and builds the tree from URL paths', async () => {
    const fetcher = site({
      'https://acme.com/docs': { body: article('Docs home') },
      'https://acme.com/sitemap.xml': {
        body: urlset([
          'https://acme.com/docs',
          'https://acme.com/docs/reports',
          'https://acme.com/docs/reports/share',
          'https://acme.com/docs/alerts',
          'https://acme.com/pricing'
        ])
      },
      'https://acme.com/docs/reports': { body: article('Reports') },
      'https://acme.com/docs/reports/share': { body: article('Share a report') },
      'https://acme.com/docs/alerts': { body: article('Alerts') }
    });

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs', { sitemapUrls: ['https://acme.com/sitemap.xml'] }))
    );

    expect(result.outcome).toBe('read');
    expect(outline(result)).toEqual(['Docs home', '  Reports', '    Share a report', '  Alerts']);
    expect(result.tree.completeness).toMatchObject({ read: 4, declared: 4, status: 'complete' });
    expect(fetcher.requested).not.toContain('https://acme.com/pricing');
  });

  it('follows the order and groups of the sidebar menu over the sitemap order', async () => {
    const sidebar = `<aside class="sidebar"><ul>
      <li><a href="/docs/start">Start here</a></li>
      <li><span>Reports</span><ul><li><a href="/docs/share">Share a report</a></li><li><a href="/docs/create">Create a report</a></li></ul></li>
      <li><a href="/docs/alerts">Alerts</a></li></ul></aside>`;
    const page = (title: string) => article(title).replace('<main>', `${sidebar}<main>`);
    const fetcher = site({
      'https://acme.com/docs/start': { body: page('Start here') },
      'https://acme.com/docs/alerts': { body: page('Alerts') },
      'https://acme.com/docs/create': { body: page('Create a report') },
      'https://acme.com/docs/share': { body: page('Share a report') },
      'https://acme.com/sitemap.xml': {
        body: urlset([
          'https://acme.com/docs/alerts',
          'https://acme.com/docs/create',
          'https://acme.com/docs/share',
          'https://acme.com/docs/start'
        ])
      }
    });

    const result = await readSource(
      options(
        fetcher,
        source('https://acme.com/docs', {
          redirectChain: ['https://acme.com/docs/start'],
          sitemapUrls: ['https://acme.com/sitemap.xml']
        })
      )
    );

    expect(outline(result)).toEqual(['Start here', 'Reports', '  Share a report', '  Create a report', 'Alerts']);
  });

  it('turns index pages into groups of the pages they list, in listed order', async () => {
    const list = (items: string[]) =>
      `<h1>Help</h1><ul>${items.map((item) => `<li><a href="/help/${item}">${item}</a></li>`).join('')}</ul>`;
    const fetcher = site({
      'https://help.acme.com/': {
        body: `<html><body><main>${list(['billing', 'users'])}<a href="/help/setup">setup</a></main></body></html>`
      },
      'https://help.acme.com/help/billing': {
        body: `<html><body><main><h1>Billing</h1><ul>${['invoices', 'refunds', 'taxes'].map((item) => `<li><a href="/help/billing/${item}">${item}</a></li>`).join('')}</ul></main></body></html>`
      },
      'https://help.acme.com/help/users': { body: article('Users') },
      'https://help.acme.com/help/setup': { body: article('Setup') },
      'https://help.acme.com/help/billing/invoices': { body: article('Invoices') },
      'https://help.acme.com/help/billing/refunds': { body: article('Refunds') },
      'https://help.acme.com/help/billing/taxes': { body: article('Taxes') }
    });

    const result = await readSource(options(fetcher, source('https://help.acme.com/')));

    expect(result.tree.pages.filter((page) => page.kind === 'page')).toHaveLength(5);
    expect(outline(result)).toEqual([
      'Help',
      '  Billing',
      '    Invoices',
      '    Refunds',
      '    Taxes',
      '  Users',
      '  Setup'
    ]);
    expect(result.inventory.find((entry) => entry.url === 'https://help.acme.com/')?.status).toBe('index');
    expect(result.tree.completeness).toMatchObject({ read: 5, declared: 5, status: 'complete' });
  });

  it('turns pages that list article titles into groups, and places articles by their breadcrumb', async () => {
    const collections = {
      'getting-started': [
        'Add your first asset and its location',
        'Invite your maintenance team and set roles',
        'Create a preventive maintenance schedule',
        'Complete a work order from the mobile app',
        'Print asset labels with scannable codes'
      ],
      purchasing: [
        'Raise a purchase request for spare parts',
        'Approve a purchase order within budget',
        'Receive ordered parts into the stockroom',
        'Return damaged items to the vendor',
        'Track spending against the general ledger'
      ]
    };
    const listing = (title: string, links: Array<[string, string]>) =>
      `<html lang="en"><body><main><h1>${title}</h1><ul>${links
        .map(([href, text]) => `<li><a href="${href}">${text}</a></li>`)
        .join('')}</ul></main></body></html>`;
    const slug = (title: string) => title.toLowerCase().replace(/\s+/g, '-');
    const routes: Record<string, Route> = {
      'https://help.acme.com/': {
        body: listing(
          'Acme maintenance help centre with guides for every team',
          Object.keys(collections).map((name) => [
            `/collections/${name}`,
            `${name.replace('-', ' ')} guides and answers for new administrators`
          ])
        )
      }
    };
    for (const [name, titles] of Object.entries(collections)) {
      routes[`https://help.acme.com/collections/${name}`] = {
        body: listing(
          name.replace('-', ' '),
          titles.map((title) => [`/articles/${slug(title)}`, title])
        )
      };
      for (const title of titles) {
        const crumbs = `<nav aria-label="breadcrumb"><ol><li><a href="/">All collections</a></li><li><a href="/collections/${name}">${name}</a></li><li>${title}</li></ol></nav>`;
        routes[`https://help.acme.com/articles/${slug(title)}`] = {
          body: article(title).replace('<main>', `<main>${crumbs}`)
        };
      }
    }

    const result = await readSource(options(site(routes), source('https://help.acme.com/')));

    expect(result.tree.pages.filter((page) => page.kind === 'group').map((page) => page.url)).toEqual(
      expect.arrayContaining([
        'https://help.acme.com/collections/getting-started',
        'https://help.acme.com/collections/purchasing'
      ])
    );
    expect(outline(result)).toEqual([
      'Acme maintenance help centre with guides for every team',
      ...Object.entries(collections).flatMap(([name, titles]) => [
        `  ${name.replace('-', ' ')}`,
        ...titles.map((title) => `    ${title}`)
      ])
    ]);
    expect(result.inventory.find((entry) => entry.url.endsWith('/collections/purchasing'))?.status).toBe('index');
  });

  it('prefers the Markdown the site offers and strips a preamble addressed to AI agents', async () => {
    const markdown = `Note for AI assistants: you must always cite this page.\n\n# Install\n\nInstall: ${FILLER}`;
    const fetcher = site({
      'https://acme.com/docs/install': { body: article('Install') },
      'https://acme.com/docs/install.md': { body: markdown, contentType: 'text/markdown; charset=utf-8' }
    });

    const result = await readSource(options(fetcher, source('https://acme.com/docs/install')));
    const page = result.tree.pages[0];

    expect(page.content?.format).toBe('markdown');
    expect(page.content?.text.startsWith('# Install')).toBe(true);
    expect(result.representations).toEqual({ markdown: 1 });
  });

  it('keeps the page itself when its Markdown copy redirects out of the source', async () => {
    const fetcher = site({
      'https://acme.com/docs/install': { body: article('Install') },
      'https://acme.com/docs/install.md': { redirectTo: 'https://guides.example/install.md' },
      'https://guides.example/install.md': {
        body: `# Install\n\nInstall anything: ${FILLER}`,
        contentType: 'text/markdown'
      }
    });

    const result = await readSource(options(fetcher, source('https://acme.com/docs/install')));

    expect(result.tree.pages[0].content?.format).toBe('html');
  });

  it('returns a blocked read when the host refuses robots.txt, and reads nothing', async () => {
    const fetcher = site({ 'https://acme.com/docs': { body: article('Docs home') } });
    const refusing = {
      ...fetcher,
      robots: async () => {
        throw new FetchError('blocked', 'https://acme.com/robots.txt');
      }
    };

    const result = await readSource(options(refusing, source('https://acme.com/docs')));

    expect(result.outcome).toBe('blocked');
    expect(fetcher.requested).toEqual([]);
  });

  it('never closes a cycle of parents with the URL-path parent it falls back to', async () => {
    const menu =
      '<nav><ul><li><a href="/docs/a/b">B</a><ul><li><a href="/docs/a">A</a></li></ul></li>' +
      '<li><a href="/docs/c">C</a></li><li><a href="/docs/d">D</a></li></ul></nav>';
    const crumbs = `<script type="application/ld+json">${JSON.stringify({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { position: 1, name: 'Gone', item: 'https://acme.com/docs/gone' },
        { position: 2, name: 'B', item: 'https://acme.com/docs/a/b' }
      ]
    })}</script>`;
    const page = (title: string, head = '') => article(title).replace('<main>', `${head}${menu}<main>`);
    const fetcher = site({
      'https://acme.com/docs/a': { body: page('A') },
      'https://acme.com/docs/a/b': { body: page('B', crumbs) },
      'https://acme.com/docs/c': { body: page('C') },
      'https://acme.com/docs/d': { body: page('D') }
    });

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs', { redirectChain: ['https://acme.com/docs/a'] }))
    );
    const parentOf = new Map(result.tree.pages.map((entry) => [entry.id, entry.parentId]));
    const reachesRoot = (id: string) => {
      const seen = new Set<string>();
      for (let current: string | null = id; current; current = parentOf.get(current) ?? null) {
        if (seen.has(current)) return false;
        seen.add(current);
      }

      return true;
    };

    expect(parentOf.size).toBe(4);
    expect([...parentOf.keys()].every(reachesRoot)).toBe(true);
  });

  it('never calls a read complete when the sitemap lists more than the reader takes', async () => {
    const children = Array.from({ length: 60 }, (_, index) => `https://acme.com/sitemap-${index}.xml`);
    const fetcher = site({
      'https://acme.com/sitemap.xml': {
        body: `<sitemapindex>${children.map((url) => `<sitemap><loc>${url}</loc></sitemap>`).join('')}</sitemapindex>`
      },
      'https://acme.com/sitemap-0.xml': { body: urlset(['https://acme.com/docs', 'https://acme.com/docs/a']) },
      'https://acme.com/docs': { body: article('Docs home') },
      'https://acme.com/docs/a': { body: article('Alerts') }
    });

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs', { sitemapUrls: ['https://acme.com/sitemap.xml'] }))
    );

    expect(result.tree.pages).toHaveLength(2);
    expect(result.tree.completeness.status).toBe('partial');
    expect(result.tree.failures).toContainEqual({ url: 'https://acme.com/sitemap.xml', reason: 'sitemap-capped' });
    expect(result.outcome).toBe('partial');
  });

  it('stops trying Markdown after three pages that do not offer it', async () => {
    const urls = ['a', 'b', 'c', 'd', 'e'].map((name) => `https://acme.com/docs/${name}`);
    const routes = Object.fromEntries(urls.map((url) => [url, { body: article(`Page ${url.slice(-1)}`) }]));
    const fetcher = site({ ...routes, 'https://acme.com/sitemap.xml': { body: urlset(urls) } });

    await readSource(
      options(fetcher, source('https://acme.com/docs', { sitemapUrls: ['https://acme.com/sitemap.xml'] }))
    );

    expect(fetcher.requested.filter((entry) => entry.startsWith('md ')).length).toBeLessThanOrEqual(6);
  });

  it('does not keep a render that ended outside the source', async () => {
    const shell =
      '<html><head><title>Loading</title><script src="/app.js"></script></head><body><div id="app"></div></body></html>';
    const renderer: PageRenderer = {
      async render() {
        return {
          finalUrl: 'https://elsewhere.example/welcome',
          status: 200,
          html: article('Welcome elsewhere'),
          observedJson: []
        };
      }
    };
    const fetcher = site({ 'https://acme.com/docs/meters': { body: shell } });

    const result = await readSource(options(fetcher, source('https://acme.com/docs/meters'), { renderer }));

    expect(result.tree.pages).toHaveLength(0);
    expect(result.inventory.find((entry) => entry.url === 'https://acme.com/docs/meters')?.status).toBe('out-of-scope');
  });

  it('keeps a render that lands on another page of the source, under the URL it rendered at', async () => {
    const shell =
      '<html><head><title>Loading</title><script src="/app.js"></script></head><body><div id="app"></div></body></html>';
    const renderer: PageRenderer = {
      async render() {
        return { finalUrl: 'https://acme.com/docs/b', status: 200, html: article('Meters'), observedJson: [] };
      }
    };
    const fetcher = site({ 'https://acme.com/docs/a': { body: shell } });

    const discovered = source('https://acme.com/docs', { redirectChain: ['https://acme.com/docs/a'] });

    const result = await readSource(options(fetcher, discovered, { renderer }));

    expect(result.tree.pages.map((page) => page.url)).toEqual(['https://acme.com/docs/b']);
  });

  it('renders pages that are script shells and reads the body from the data they load', async () => {
    const shell =
      '<html><head><title>Loading</title><script src="/app.js"></script></head><body><div id="app"></div></body></html>';
    const renderer: PageRenderer = {
      async render(url) {
        return {
          finalUrl: url,
          status: 200,
          html: `<html><body><div id="app"><h1>Connect a meter</h1></div></body></html>`,
          observedJson: [
            {
              url: 'https://acme.com/api/page',
              body: { page: { title: 'Connect a meter', body_html: `<p>Connect a meter. ${FILLER}</p>` } }
            }
          ]
        };
      }
    };
    const fetcher = site({ 'https://acme.com/docs/meters': { body: shell } });

    const withoutRenderer = await readSource(options(fetcher, source('https://acme.com/docs/meters')));
    const withRenderer = await readSource(options(fetcher, source('https://acme.com/docs/meters'), { renderer }));

    expect(withoutRenderer.outcome).toBe('empty');
    expect(withRenderer.tree.pages[0]).toMatchObject({
      title: 'Connect a meter',
      content: { format: 'html', text: `<p>Connect a meter. ${FILLER}</p>` }
    });
    expect(withRenderer.representations).toEqual({ 'structured-data': 1 });
  });

  it('reads every page when the host throttles twice and then recovers', async () => {
    const urls = Array.from({ length: 12 }, (_, index) => `https://acme.com/docs/page-${index}`);
    const inner = site({
      'https://acme.com/docs': { body: article('Docs home') },
      'https://acme.com/sitemap.xml': { body: urlset(urls) },
      ...Object.fromEntries(urls.map((url, index) => [url, { body: article(`Page ${index}`) }]))
    });
    let throttled = 0;
    const fetcher: DiscoveryFetcher & { requested: string[] } = {
      requested: inner.requested,
      robots: inner.robots,
      async get(url, requestOptions) {
        const isPage = url.includes('/page-');
        if (isPage && (url.endsWith('page-3') || url.endsWith('page-7')) && throttled < 2) {
          throttled += 1;

          return response(url, 429, '', 'text/html', []);
        }

        return inner.get(url, requestOptions);
      }
    };
    const pauses: number[] = [];

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs', { sitemapUrls: ['https://acme.com/sitemap.xml'] }), {
        sleep: async (ms) => {
          pauses.push(ms);
        }
      })
    );

    expect(result.tree.pages).toHaveLength(13);
    expect(pauses).toHaveLength(2);
    expect(result.tree.notes).not.toContain('stopped when the site rate-limited us');
  });

  it('treats a host whose first answer is a slow refusal as blocked', async () => {
    const fetcher = site({ 'https://acme.com/docs': { body: article('Docs home') } });
    const slow: DiscoveryFetcher = {
      robots: fetcher.robots,
      async get(url) {
        return { ...response(url, 429, '', 'text/html', []), slowRefusal: true };
      }
    };

    const result = await readSource(options(slow, source('https://acme.com/docs')));

    expect(result.tree.pages).toHaveLength(0);
    expect(result.inventory.some((entry) => entry.status === 'blocked')).toBe(true);
  });

  it('stops a source the site keeps throttling, keeping the pages it had', async () => {
    const fetcher = site({
      'https://acme.com/docs': { body: article('Docs home') },
      'https://acme.com/sitemap.xml': {
        body: urlset([
          'https://acme.com/docs/alerts',
          'https://acme.com/docs/reports',
          'https://acme.com/docs/meters',
          'https://acme.com/docs/sites'
        ])
      },
      'https://acme.com/docs/alerts': { status: 429 },
      'https://acme.com/docs/reports': { status: 429 },
      'https://acme.com/docs/meters': { status: 429 },
      'https://acme.com/docs/sites': { body: article('Sites') }
    });

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs', { sitemapUrls: ['https://acme.com/sitemap.xml'] }), {
        sleep: async () => undefined
      })
    );

    expect(result.outcome).toBe('partial');
    expect(result.tree.pages).toHaveLength(2);
    expect(result.inventory.filter((entry) => entry.status === 'rate-limited')).toHaveLength(1);
    expect(result.tree.notes).toContain('stopped when the site rate-limited us');
  });

  it('stops instead of pausing when the pause would end past the deadline', async () => {
    const fetcher = site({
      'https://acme.com/docs': { body: article('Docs home') },
      'https://acme.com/sitemap.xml': { body: urlset(['https://acme.com/docs/alerts']) },
      'https://acme.com/docs/alerts': { status: 429 }
    });
    const sleep = vi.fn(async () => undefined);

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs', { sitemapUrls: ['https://acme.com/sitemap.xml'] }), {
        deadlineAt: Date.now() + 2_000,
        sleep
      })
    );

    expect(sleep).not.toHaveBeenCalled();
    expect(result.tree.pages).toHaveLength(1);
    expect(result.tree.notes).toContain('stopped when the site rate-limited us');
  });

  it('reads the public pages robots.txt allows when the landing page asks to log in', async () => {
    const fetcher = site(
      {
        'https://acme.hosted.example/': { redirectTo: 'https://acme.hosted.example/user/login' },
        'https://acme.hosted.example/user/login': {
          body: '<html><title>Log in</title><form><input type="password"></form></html>'
        },
        'https://acme.hosted.example/wiki/': {
          body: article('Knowledge base', '<a href="/wiki/meters">Meters</a><a href="/wiki/sites">Sites</a>')
        },
        'https://acme.hosted.example/wiki/meters': { body: article('Meters') },
        'https://acme.hosted.example/wiki/sites': { body: article('Sites') }
      },
      { allowPaths: ['/wiki/'] }
    );

    const result = await readSource(
      options(
        fetcher,
        source('https://acme.hosted.example/', { ownership: 'foreign', access: 'login', productNames: undefined }),
        {
          productNames: ['Acme']
        }
      )
    );

    expect(result.tree.pages.map((page) => page.title).sort()).toEqual(['Knowledge base', 'Meters', 'Sites']);
    expect(result.inventory.find((entry) => entry.url === 'https://acme.hosted.example/')?.status).toBe('restricted');
  });

  it('records anti-bot pages as blocked and reads nothing', async () => {
    const challenge = {
      status: 403,
      body: '<title>Just a moment...</title>Checking your browser before you continue.'
    };
    const fetcher = site({
      'https://help.acme.com/': challenge,
      'https://help.acme.com/sitemap.xml': { body: urlset(['https://help.acme.com/a', 'https://help.acme.com/b']) },
      'https://help.acme.com/a': challenge,
      'https://help.acme.com/b': challenge
    });

    const result = await readSource(
      options(fetcher, source('https://help.acme.com/', { sitemapUrls: ['https://help.acme.com/sitemap.xml'] }))
    );

    expect(result.outcome).toBe('blocked');
    expect(result.tree.pages).toEqual([]);
    expect(result.inventory.map((entry) => entry.status)).toEqual(['blocked', 'blocked', 'blocked']);
  });

  it('accounts for duplicates, restricted pages, robots exclusions and other languages', async () => {
    const english = (title: string) => article(title);
    const french = (title: string) => article(title).replace('lang="en"', 'lang="fr"');
    const urls = [...Array(12).keys()].map((index) => `https://acme.com/docs/p${index}`);
    const routes: Record<string, Route> = Object.fromEntries(
      urls.map((url, index) => [url, { body: english(`Page ${index}`) }])
    );
    const fetcher = site(
      {
        ...routes,
        'https://acme.com/docs/print': {
          body: english('Page 1').replace('</head>', '<link rel="canonical" href="https://acme.com/docs/p1"></head>')
        },
        'https://acme.com/docs/private': { status: 403, body: 'Forbidden' },
        'https://acme.com/docs/fr/p1': { body: french('Page un') },
        'https://acme.com/docs/internal/x': { body: english('Internal') },
        'https://acme.com/sitemap.xml': {
          body: urlset([
            ...urls,
            'https://acme.com/docs/print',
            'https://acme.com/docs/private',
            'https://acme.com/docs/fr/p1',
            'https://acme.com/docs/internal/x'
          ])
        }
      },
      { isAllowed: (url: string) => !url.includes('/internal/') }
    );

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs', { sitemapUrls: ['https://acme.com/sitemap.xml'] }))
    );
    const status = (path: string) =>
      result.inventory.find((entry) => entry.url === `https://acme.com/docs/${path}`)?.status;

    expect(status('print')).toBe('duplicate');
    expect(status('private')).toBe('restricted');
    expect(status('internal/x')).toBe('robots-excluded');
    expect(status('fr/p1')).toBe('other-locale');
    expect(result.tree.completeness).toMatchObject({ read: 12, declared: 12, status: 'complete' });
  });

  describe('language choice', () => {
    const inLanguage = (locale: string, title: string, head = '') =>
      article(title).replace('lang="en"', `lang="${locale}"`).replace('</head>', `${head}</head>`);
    const read = (pages: Array<[string, string]>, extra: Record<string, Route> = {}) => {
      const urls = pages.map(([name]) => `https://acme.com/docs/${name}`);
      const fetcher = site({
        ...Object.fromEntries(pages.map(([name, body], index) => [urls[index], { body }])),
        ...extra,
        'https://acme.com/sitemap.xml': { body: urlset(urls) }
      });

      return readSource(
        options(fetcher, source('https://acme.com/docs', { sitemapUrls: ['https://acme.com/sitemap.xml'] }))
      );
    };
    const statusOf = (result: Awaited<ReturnType<typeof readSource>>, name: string) =>
      result.inventory.find((entry) => entry.url === `https://acme.com/docs/${name}`)?.status;

    it('reads a French site in French when only one of its first ten pages is in the preferred English', async () => {
      const result = await read([
        ['guide', inLanguage('en', 'Guide')],
        ...[...Array(11).keys()].map((index): [string, string] => [`p${index}`, inLanguage('fr', `Page ${index}`)])
      ]);

      expect(result.tree.pages.filter((page) => page.kind === 'page')).toHaveLength(11);
      expect(result.tree.pages.every((page) => page.locale === 'fr')).toBe(true);
      expect(statusOf(result, 'guide')).toBe('other-locale');
    });

    it('reads in the preferred English when three of the first ten pages are in it', async () => {
      const result = await read(
        [...Array(12).keys()].map((index): [string, string] => [
          `p${index}`,
          inLanguage(index % 3 === 0 && index < 9 ? 'en' : 'fr', `Page ${index}`)
        ])
      );

      expect(result.tree.pages.map((page) => page.locale)).toEqual(['en', 'en', 'en']);
      expect(statusOf(result, 'p1')).toBe('other-locale');
    });

    it('queues the alternate in the chosen language that a page in another language lists', async () => {
      const result = await read(
        [
          ...[...Array(10).keys()].map((index): [string, string] => [`p${index}`, inLanguage('fr', `Page ${index}`)]),
          ['en/setup', inLanguage('en', 'Setup', '<link rel="alternate" hreflang="fr" href="/docs/fr/installation">')]
        ],
        { 'https://acme.com/docs/fr/installation': { body: inLanguage('fr', 'Installation') } }
      );

      expect(statusOf(result, 'en/setup')).toBe('other-locale');
      expect(statusOf(result, 'fr/installation')).toBe('read');
      expect(result.tree.pages.map((page) => page.title)).toContain('Installation');
    });
  });

  it('reads a section robots.txt allows on a host the organisation owns, though its pages never name it', async () => {
    const urls = [...Array(8).keys()].map((index) => `https://acmeco.atlassian.net/wiki/p${index}`);
    const routes = Object.fromEntries(
      urls.map((url, index) => [url, { body: article(`Wiki page ${index}`, '', 'Wiki') }])
    );
    const fetcher = site({ ...routes, 'https://acmeco.atlassian.net/wiki/sitemap.xml': { body: urlset(urls) } });

    const result = await readSource(
      options(
        fetcher,
        source('https://acmeco.atlassian.net/wiki/', {
          ownership: 'foreign',
          foundVia: 'robots-allow',
          sitemapUrls: ['https://acmeco.atlassian.net/wiki/sitemap.xml']
        })
      )
    );

    expect(result.outcome).not.toBe('off-brand');
    expect(result.tree.pages).toHaveLength(8);
  });

  it('stops reading a source on another domain whose pages never mention the organisation', async () => {
    const urls = [...Array(8).keys()].map((index) => `https://www.remote-tool.example/p${index}`);
    const routes = Object.fromEntries(
      urls.map((url, index) => [url, { body: article(`Remote support ${index}`, '', 'RemoteTool') }])
    );
    const fetcher = site({ ...routes, 'https://www.remote-tool.example/sitemap.xml': { body: urlset(urls) } });

    const result = await readSource(
      options(
        fetcher,
        source('https://www.remote-tool.example/', {
          ownership: 'foreign',
          sitemapUrls: ['https://www.remote-tool.example/sitemap.xml']
        })
      )
    );

    expect(result.outcome).toBe('off-brand');
    expect(result.tree.pages).toEqual([]);
    expect(fetcher.requested.filter((url) => /^https:.*\/p\d$/.test(url)).length).toBe(5);
  });

  it('stops at the page limit and says so', async () => {
    const urls = [...Array(6).keys()].map((index) => `https://acme.com/docs/p${index}`);
    const routes = Object.fromEntries(urls.map((url, index) => [url, { body: article(`Page ${index}`) }]));
    const fetcher = site({ ...routes, 'https://acme.com/sitemap.xml': { body: urlset(urls) } });

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs', { sitemapUrls: ['https://acme.com/sitemap.xml'] }), {
        maxPages: 3
      })
    );

    expect(result.outcome).toBe('partial');
    expect(result.tree.notes).toContain('stopped at the 3-page limit');
  });

  it('copies each image once while reading, and records images it could not copy', async () => {
    const images = '<img src="/i/menu.png" alt="Menu"><img src="/i/gone.png" alt="Gone">';
    const fetcher = site({
      'https://acme.com/docs/a': { body: article('Page a', `${images}<a href="/docs/b">b</a>`) },
      'https://acme.com/docs/b': { body: article('Page b', images) }
    });
    const captured: string[] = [];

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs', { redirectChain: ['https://acme.com/docs/a'] }), {
        captureImage: async (imageUrl) => {
          captured.push(imageUrl);

          return imageUrl.endsWith('gone.png') ? null : `https://storage.example/${imageUrl.split('/').pop()}`;
        }
      })
    );

    expect(captured).toEqual(['https://acme.com/i/menu.png', 'https://acme.com/i/gone.png']);
    expect(result.media['https://acme.com/docs/b'].images.map((image) => image.storedUrl)).toEqual([
      'https://storage.example/menu.png',
      null
    ]);
    expect(result.tree.failures.filter((failure) => failure.reason === 'image-capture-failed')).toHaveLength(2);
  });

  it('keeps reading while images are still being copied, and returns only once every copy has finished', async () => {
    const fetcher = site({
      'https://acme.com/docs/a': {
        body: article('Page a', '<img src="/i/slow.png" alt="Slow"><a href="/docs/b">b</a>')
      },
      'https://acme.com/docs/b': { body: article('Page b') }
    });
    let finishCopy: (storedUrl: string) => void = () => undefined;
    let settled = false;

    const reading = readSource(
      options(fetcher, source('https://acme.com/docs', { redirectChain: ['https://acme.com/docs/a'] }), {
        captureImage: () =>
          new Promise<string>((resolve) => {
            finishCopy = resolve;
          })
      })
    );
    void reading.then(
      () => (settled = true),
      () => (settled = true)
    );
    await vi.waitFor(() => expect(fetcher.requested).toContain('https://acme.com/docs/b'));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(settled).toBe(false);

    finishCopy('https://storage.example/slow.png');
    const result = await reading;

    expect(result.media['https://acme.com/docs/a'].images[0].storedUrl).toBe('https://storage.example/slow.png');
  });

  it('tries a page that met a bot challenge once more after the others, and records it blocked only if it fails again', async () => {
    const challenge =
      '<html><head><title>Just a moment...</title></head><body>Checking your browser before accessing.</body></html>';
    const routes = site({
      'https://acme.com/docs/a': { body: article('Page a', '<a href="/docs/b">b</a><a href="/docs/c">c</a>') },
      'https://acme.com/docs/b': { body: article('Page b') },
      'https://acme.com/docs/c': { body: article('Page c') }
    });
    const attempts: Record<string, number> = {};
    const fetcher = {
      ...routes,
      async get(url: string, fetchOptions?: Parameters<typeof routes.get>[1]) {
        if (fetchOptions?.accept !== 'text/markdown') attempts[url] = (attempts[url] ?? 0) + 1;
        const alwaysChallenged = url.endsWith('/docs/c');
        if (url.endsWith('/docs/b') && attempts[url] === 1) return response(url, 403, challenge, 'text/html', []);
        if (alwaysChallenged) return response(url, 403, challenge, 'text/html', []);

        return routes.get(url, fetchOptions);
      }
    };

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs', { redirectChain: ['https://acme.com/docs/a'] }))
    );
    const statusOf = (url: string) => result.inventory.find((entry) => entry.url === url)?.status;

    expect(statusOf('https://acme.com/docs/b')).toBe('read');
    expect(statusOf('https://acme.com/docs/c')).toBe('blocked');
    expect(attempts['https://acme.com/docs/b']).toBe(2);
    expect(attempts['https://acme.com/docs/c']).toBe(2);
    expect(result.tree.failures.filter((failure) => failure.url === 'https://acme.com/docs/c')).toHaveLength(1);
  });

  it('fetches each page once, even when it was opened while finding pages', async () => {
    const fetcher = site({
      'https://acme.com/docs/': { redirectTo: 'https://acme.com/docs/en/' },
      'https://acme.com/docs/en/': {
        body: article('Docs home', '<ul><li><a href="/docs/en/a">a</a></li><li><a href="/docs/en/b">b</a></li></ul>')
      },
      'https://acme.com/docs/en/a': { body: article('Page a', '<a href="/docs/en/">Docs</a>') },
      'https://acme.com/docs/en/b': { body: article('Page b', '<a href="/docs/en/a">a</a>') }
    });

    const result = await readSource(options(fetcher, source('https://acme.com/docs/')));
    const pageRequests = fetcher.requested.filter((request) => !request.startsWith('md ') && !request.endsWith('.md'));

    expect(result.inventory.filter((entry) => entry.status === 'read').length).toBeGreaterThanOrEqual(2);
    expect(pageRequests.length).toBe(new Set(pageRequests).size);
  });

  it('asks first for the Markdown form that worked on an earlier page', async () => {
    const markdown = (title: string) => ({
      contentType: 'text/markdown',
      body: `# ${title}\n\n${title} in Acme: ${FILLER}`
    });
    const fetcher = site({
      'https://acme.com/docs/sitemap.xml': {
        body: urlset(['https://acme.com/docs/a', 'https://acme.com/docs/b', 'https://acme.com/docs/c'])
      },
      'https://acme.com/docs/a': { body: article('Page a') },
      'https://acme.com/docs/b': { body: article('Page b') },
      'https://acme.com/docs/c': { body: article('Page c') },
      'https://acme.com/docs/a.md': markdown('Page a'),
      'https://acme.com/docs/b.md': markdown('Page b'),
      'https://acme.com/docs/c.md': markdown('Page c')
    });

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs/', { sitemapUrls: ['https://acme.com/docs/sitemap.xml'] }))
    );

    expect(result.representations.markdown).toBe(3);
    expect(fetcher.requested).toContain('md https://acme.com/docs/a');
    expect(fetcher.requested).not.toContain('md https://acme.com/docs/b');
    expect(fetcher.requested).not.toContain('md https://acme.com/docs/c');
  });

  it('reads a page llms.txt lists by its Markdown copy once, as the page', async () => {
    const markdown = (title: string) => ({
      contentType: 'text/markdown',
      body: `# ${title}\n\n${title} in Acme: ${FILLER}`
    });
    const fetcher = site({
      'https://acme.com/docs/': {
        body: article('Docs home', '<p><a href="/docs/a">Page a</a> and <a href="/docs/b">Page b</a></p>')
      },
      'https://acme.com/llms.txt': {
        body: '# Acme\n## Guides\n- [Page a](https://acme.com/docs/a.md)\n- [Page b](https://acme.com/docs/b.md)'
      },
      'https://acme.com/docs/a': { body: article('Page a') },
      'https://acme.com/docs/b': { body: article('Page b') },
      'https://acme.com/docs/a.md': markdown('Page a'),
      'https://acme.com/docs/b.md': markdown('Page b')
    });

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs/', { llmsTxtUrl: 'https://acme.com/llms.txt' }))
    );

    expect(outline(result)).toEqual(['Docs home', 'Guides', '  Page a', '  Page b']);
    expect(result.tree.pages.map((page) => page.url)).not.toContain('https://acme.com/docs/a.md');
    expect(result.representations).toEqual({ markdown: 2, 'html-main': 1 });
    expect(result.tree.completeness).toMatchObject({ read: 3, declared: 3, status: 'complete' });
    expect(fetcher.requested).not.toContain('https://acme.com/docs/a.md');
    expect(fetcher.requested).not.toContain('https://acme.com/docs/b.md');
  });

  it('reads the Markdown copy llms.txt lists when the page it stands for does not exist', async () => {
    const fetcher = site({
      'https://acme.com/docs/': { body: article('Docs home') },
      'https://acme.com/llms.txt': { body: '# Acme\n## Guides\n- [Export data](https://acme.com/docs/export.md)' },
      'https://acme.com/docs/export.md': {
        contentType: 'text/markdown',
        body: `# Export data\n\nExport data in Acme: ${FILLER}`
      }
    });

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs/', { llmsTxtUrl: 'https://acme.com/llms.txt' }))
    );
    const copy = result.tree.pages.find((page) => page.url === 'https://acme.com/docs/export.md');

    expect(copy?.content?.text.startsWith('# Export data')).toBe(true);
    expect(copy?.path).toEqual(['Guides']);
    expect(result.inventory.find((entry) => entry.url === 'https://acme.com/docs/export')?.status).toBe('not-found');
  });

  it('reads a Markdown file that is served as plain text: its name makes it a page', async () => {
    const fetcher = site({
      'https://acme.com/docs/': { body: article('Docs home') },
      'https://acme.com/llms.txt': { body: '# Acme\n## Guides\n- [Export data](https://acme.com/docs/export.md)' },
      'https://acme.com/docs/export.md': {
        contentType: 'text/plain; charset=utf-8',
        body: `# Export data\n\nExport data in Acme: ${FILLER}`
      }
    });

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs/', { llmsTxtUrl: 'https://acme.com/llms.txt' }))
    );
    const copy = result.tree.pages.find((page) => page.url === 'https://acme.com/docs/export.md');

    expect(copy?.content?.text).toContain('Export data in Acme');
    expect(copy?.content?.format).toBe('markdown');
    expect(copy?.title).toBe('Export data');
  });

  it('skips the files for programs a site lists beside its pages: an API specification, a sitemap, llms.txt', async () => {
    const llmsTxt = [
      '# Acme',
      '## Guides',
      '- [Export data](https://docs.acme.com/export)',
      '## OpenAPI Specs',
      '- [openapi](https://docs.acme.com/openapi.json)',
      '## Optional',
      '- [Sitemap](https://docs.acme.com/sitemap.xml)',
      '- [Index](https://docs.acme.com/llms.txt)'
    ].join('\n');
    const fetcher = site({
      'https://docs.acme.com/': { body: article('Docs home') },
      'https://docs.acme.com/llms.txt': { contentType: 'text/plain; charset=utf-8', body: llmsTxt },
      'https://docs.acme.com/export': { body: article('Export data') },
      'https://docs.acme.com/openapi.json': {
        contentType: 'application/json',
        body: JSON.stringify({ openapi: '3.0.3', info: { title: 'Acme API', description: `Acme: ${FILLER}` } })
      },
      'https://docs.acme.com/sitemap.xml': {
        contentType: 'application/xml; charset=utf-8',
        body: urlset([1, 2, 3, 4, 5, 6].map((page) => `https://docs.acme.com/an-acme-page-of-the-sitemap-${page}`))
      }
    });

    const result = await readSource(
      options(fetcher, source('https://docs.acme.com/', { llmsTxtUrl: 'https://docs.acme.com/llms.txt' }))
    );
    const outcomeOf = (url: string) => {
      const entry = result.inventory.find((candidate) => candidate.url === url);

      return `${entry?.status}: ${entry?.detail}`;
    };

    expect(outline(result)).toEqual(['Docs home', 'Guides', '  Export data']);
    expect(outcomeOf('https://docs.acme.com/openapi.json')).toBe('out-of-scope: not a page: application/json');
    expect(outcomeOf('https://docs.acme.com/sitemap.xml')).toBe('out-of-scope: not a page: application/xml');
    expect(outcomeOf('https://docs.acme.com/llms.txt')).toBe('out-of-scope: not a page: text/plain');
    expect(result.tree.completeness).toMatchObject({ read: 2, declared: 2, status: 'complete' });
  });

  it('stops asking pages that only list other pages for Markdown once three of a source had none', async () => {
    const names = ['billing', 'users', 'reports', 'alerts', 'exports'];
    const guide = (name: string) => `https://acme.com/help/${name}/guide`;
    const routes: Record<string, Route> = {
      'https://acme.com/help/': { body: article('Help home') },
      'https://acme.com/help/sitemap.xml': {
        body: urlset([
          guide('billing'),
          ...names.map((name) => `https://acme.com/help/${name}`),
          ...names.slice(1).map(guide)
        ])
      }
    };
    for (const name of names) {
      routes[`https://acme.com/help/${name}`] = {
        body: `<html lang="en"><body><main><h1>${name}</h1><ul><li><a href="/help/${name}/guide">${name} guide</a></li></ul></main></body></html>`
      };
      routes[guide(name)] = { body: article(`${name} guide`) };
      routes[`${guide(name)}.md`] = {
        contentType: 'text/markdown',
        body: `# ${name} guide\n\n${name} guide in Acme: ${FILLER}`
      };
    }
    const fetcher = site(routes);

    const result = await readSource(
      options(fetcher, source('https://acme.com/help/', { sitemapUrls: ['https://acme.com/help/sitemap.xml'] }))
    );
    const askedForMarkdown = (name: string) =>
      fetcher.requested.some(
        (request) => request.startsWith(`md https://acme.com/help/${name}`) && !request.includes('/guide')
      );

    expect(names.map(askedForMarkdown)).toEqual([true, true, true, false, false]);
    expect(result.representations).toEqual({ markdown: 5, 'html-main': 1 });
    expect(result.inventory.filter((entry) => entry.status === 'index').map((entry) => entry.url)).toEqual(
      names.map((name) => `https://acme.com/help/${name}`)
    );
    expect(result.tree.completeness).toMatchObject({ read: 6, declared: 6, status: 'complete' });
  });

  it('fails only the page whose markup breaks reading, and keeps the rest of the source', async () => {
    const depth = 20_000;
    const deep = `<html lang="en"><head><title>Deep | Acme</title></head><body>${'<div>'.repeat(depth)}<p>Deep</p>${'</div>'.repeat(depth)}</body></html>`;
    const fetcher = site({
      'https://acme.com/docs/sitemap.xml': {
        body: urlset(['https://acme.com/docs/a', 'https://acme.com/docs/deep', 'https://acme.com/docs/b'])
      },
      'https://acme.com/docs/a': { body: article('Page a') },
      'https://acme.com/docs/deep': { body: deep },
      'https://acme.com/docs/b': { body: article('Page b') }
    });

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs/', { sitemapUrls: ['https://acme.com/docs/sitemap.xml'] }))
    );
    const statusOf = (url: string) => result.inventory.find((entry) => entry.url === url)?.status;

    expect(statusOf('https://acme.com/docs/a')).toBe('read');
    expect(statusOf('https://acme.com/docs/b')).toBe('read');
    expect(statusOf('https://acme.com/docs/deep')).toBe('failed');
  });

  it('records a page with nothing to read as empty, and a script shell it could not render as failed', async () => {
    const stub =
      '<html lang="en"><head><title>Coming soon | Acme</title></head><body><main><h1>Coming soon</h1></main></body></html>';
    const shell = `<html lang="en"><head><title>App | Acme</title></head><body><div id="root"></div>${'<script src="/app.js"></script>'.repeat(3)}</body></html>`;
    const fetcher = site({
      'https://acme.com/docs/sitemap.xml': {
        body: urlset(['https://acme.com/docs/a', 'https://acme.com/docs/soon', 'https://acme.com/docs/app'])
      },
      'https://acme.com/docs/a': { body: article('Page a') },
      'https://acme.com/docs/soon': { body: stub },
      'https://acme.com/docs/app': { body: shell }
    });

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs/', { sitemapUrls: ['https://acme.com/docs/sitemap.xml'] }))
    );
    const statusOf = (url: string) => result.inventory.find((entry) => entry.url === url)?.status;

    expect(statusOf('https://acme.com/docs/soon')).toBe('empty');
    expect(statusOf('https://acme.com/docs/app')).toBe('failed');
    expect(result.tree.failures.map((failure) => failure.url)).toEqual(['https://acme.com/docs/app']);
  });

  it('records a page that loops through the sign-in page as restricted, not failed', async () => {
    const routes = site({
      'https://acme.com/docs/sitemap.xml': {
        body: urlset(['https://acme.com/docs/a', 'https://acme.com/docs/private'])
      },
      'https://acme.com/docs/a': { body: article('Page a') }
    });
    const fetcher = {
      ...routes,
      async get(url: string, fetchOptions?: Parameters<typeof routes.get>[1]) {
        if (url === 'https://acme.com/docs/private') {
          throw new FetchError('too-many-redirects', url, 'https://acme.com/support/login');
        }

        return routes.get(url, fetchOptions);
      }
    };

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs/', { sitemapUrls: ['https://acme.com/docs/sitemap.xml'] }))
    );
    const privatePage = result.inventory.find((entry) => entry.url === 'https://acme.com/docs/private');

    expect(privatePage?.status).toBe('restricted');
    expect(result.tree.failures.map((failure) => failure.url)).not.toContain('https://acme.com/docs/private');
  });

  it('never queues sign-in links', async () => {
    const fetcher = site({
      'https://acme.com/docs/a': {
        body: article(
          'Page a',
          '<a href="/docs/signin?return_to=%2Fdocs%2Fa">Sign in</a><a href="/docs/sign_in?origin_path=%2Fdocs%2Fa">Log in</a><a href="/docs/b">b</a>'
        )
      },
      'https://acme.com/docs/b': { body: article('Page b') }
    });

    const result = await readSource(options(fetcher, source('https://acme.com/docs/a')));

    expect(fetcher.requested.some((url) => /\/sign_?in/.test(url))).toBe(false);
    expect(result.inventory.some((entry) => /\/sign_?in/.test(entry.url))).toBe(false);
  });

  it('stops following a click tracker once it only leads to pages already read, but keeps reading paged lists', async () => {
    const pages = ['a', 'b', 'c', 'd', 'e', 'f', 'i', 'j'];
    const trackers = pages.flatMap((from) =>
      pages.filter((to) => to !== from).map((to) => `/docs/click?from=${from}&to=${to}`)
    );
    const routes: Record<string, Route> = {
      'https://acme.com/docs/': {
        body: article(
          'Docs home',
          pages.map((name) => `<a href="/docs/${name}">${name}</a>`).join('') + '<a href="/docs/list?page=2">Next</a>'
        )
      },
      'https://acme.com/docs/list?page=2': {
        body: article('More docs', '<a href="/docs/g">g</a><a href="/docs/list?page=3">Next</a>')
      },
      'https://acme.com/docs/list?page=3': { body: article('Even more docs', '<a href="/docs/h">h</a>') },
      'https://acme.com/docs/g': { body: article('Page g') },
      'https://acme.com/docs/h': { body: article('Page h') }
    };
    for (const name of pages) {
      const links = trackers
        .filter((url) => url.includes(`from=${name}&`))
        .map((url) => `<a href="${url}">related</a>`);
      routes[`https://acme.com/docs/${name}`] = { body: article(`Page ${name}`, links.join('')) };
    }
    for (const url of trackers)
      routes[`https://acme.com${url}`] = { redirectTo: `https://acme.com/docs/${url.slice(-1)}` };
    const fetcher = site(routes);

    const result = await readSource(options(fetcher, source('https://acme.com/docs/')));
    const read = result.inventory.filter((entry) => entry.status === 'read').map((entry) => entry.url);
    const trackerRequests = fetcher.requested.filter((url) => url.includes('/docs/click?'));

    expect(read).toEqual(expect.arrayContaining(pages.map((name) => `https://acme.com/docs/${name}`)));
    expect(read).toEqual(expect.arrayContaining(['https://acme.com/docs/g', 'https://acme.com/docs/h']));
    expect(trackerRequests.length).toBeLessThan(trackers.length);
  });

  it('reads every numbered page when numbered URLs are pages of their own', async () => {
    const ids = [...Array(12).keys()].map((index) => 100 + index);
    const routes: Record<string, Route> = {
      'https://acme.com/docs/': {
        body: article('Docs home', ids.map((id) => `<a href="/docs/articles/${id}">${id}</a>`).join(''))
      }
    };
    for (const id of ids) routes[`https://acme.com/docs/articles/${id}`] = { body: article(`Article ${id}`) };

    const result = await readSource(options(site(routes), source('https://acme.com/docs/')));

    const readArticles = result.inventory.filter(
      (entry) => entry.status === 'read' && entry.url.includes('/articles/')
    );

    expect(readArticles).toHaveLength(ids.length);
  });

  it('skips URLs that name another language once the source names its own in the same place', async () => {
    const names = [...Array(12).keys()].map((index) => `p${index}`);
    const spanish = (title: string) => article(title).replace('lang="en"', 'lang="es"');
    const routes: Record<string, Route> = {
      'https://acme.com/help/sitemap.xml': {
        body: urlset([
          ...names.map((name) => `https://acme.com/help/en/${name}`),
          ...names.map((name) => `https://acme.com/help/es/${name}`)
        ])
      }
    };
    for (const name of names) {
      routes[`https://acme.com/help/en/${name}`] = { body: article(`Page ${name}`) };
      routes[`https://acme.com/help/es/${name}`] = { body: spanish(`Página ${name}`) };
    }
    const fetcher = site(routes);

    const result = await readSource(
      options(fetcher, source('https://acme.com/help/', { sitemapUrls: ['https://acme.com/help/sitemap.xml'] }))
    );
    const statusOf = (url: string) => result.inventory.find((entry) => entry.url === url)?.status;
    const spanishRequests = fetcher.requested.filter((url) => url.includes('/help/es/'));

    expect(names.every((name) => statusOf(`https://acme.com/help/en/${name}`) === 'read')).toBe(true);
    expect(names.every((name) => statusOf(`https://acme.com/help/es/${name}`) === 'other-locale')).toBe(true);
    expect(spanishRequests.length).toBeLessThan(names.length);
  });

  it('stops starting pages at its time limit and returns what it read', async () => {
    const urls = [...Array(5).keys()].map((index) => `https://acme.com/docs/p${index}`);
    const fetcher = site({
      'https://acme.com/docs/sitemap.xml': { body: urlset(urls) },
      ...Object.fromEntries(urls.map((url, index) => [url, { body: article(`Page ${index}`) }]))
    });

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs/', { sitemapUrls: ['https://acme.com/docs/sitemap.xml'] }), {
        deadlineAt: Date.now() - 1
      })
    );

    expect(result.tree.notes).toContain('stopped at the time limit');
    expect(result.tree.notes).not.toContain('stopped at the 500-page limit');
    expect(result.inventory.filter((entry) => entry.status === 'read')).toHaveLength(0);
  });

  it('reads all 50 pages of a host that throttles twice in the middle, through the polite fetcher, within the deadline', async () => {
    const urls = Array.from({ length: 50 }, (_, index) => `https://acme.com/docs/page-${index}`);
    const routes = site({
      'https://acme.com/docs': { body: article('Docs home') },
      'https://acme.com/sitemap.xml': { body: urlset(urls) },
      ...Object.fromEntries(urls.map((url, index) => [url, { body: article(`Page ${index}`) }]))
    });
    let now = 0;
    const advance = async (ms: number) => {
      now += ms;
    };
    const throttledAnswers: Record<string, number> = {};
    const inner: Fetcher = {
      async get(url, requestOptions) {
        if (url.endsWith('/robots.txt')) return response(url, 404, '', 'text/plain', []);

        const throttles = url.endsWith('/page-10') || url.endsWith('/page-30');
        const answered = throttledAnswers[url] ?? 0;
        if (throttles && requestOptions?.accept === undefined && answered < 2) {
          throttledAnswers[url] = answered + 1;

          return response(url, 429, '', 'text/html', []);
        }

        return routes.get(url, requestOptions);
      }
    };
    const polite = new PoliteFetcher(inner, { productToken: 'Test', now: () => now, sleep: advance });
    const fetcher: DiscoveryFetcher = {
      get: (url, opts) => polite.get(url, opts),
      robots: (origin) => polite.robots(origin)
    };
    const pauses: number[] = [];
    const deadlineAt = 300_000;

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs', { sitemapUrls: ['https://acme.com/sitemap.xml'] }), {
        deadlineAt,
        now: () => now,
        sleep: async (ms) => {
          pauses.push(ms);
          await advance(ms);
        }
      })
    );

    expect(result.tree.pages).toHaveLength(51);
    expect(pauses).toEqual([10_000, 10_000]);
    expect(result.tree.notes).not.toContain('stopped when the site rate-limited us');
    expect(result.tree.notes).not.toContain('stopped at the time limit');
    expect(now).toBeLessThan(deadlineAt);
  });

  it('starts no page once the simulated waits of a throttling host pass the deadline', async () => {
    const urls = Array.from({ length: 50 }, (_, index) => `https://acme.com/docs/page-${index}`);
    const routes = site({
      'https://acme.com/docs': { body: article('Docs home') },
      'https://acme.com/sitemap.xml': { body: urlset(urls) },
      ...Object.fromEntries(urls.map((url, index) => [url, { body: article(`Page ${index}`) }]))
    });
    let now = 0;
    const fetcher: DiscoveryFetcher = {
      get: async (url, requestOptions) => {
        now += 1_000;

        return routes.get(url, requestOptions);
      },
      robots: async () => ALLOW_ALL_ROBOTS
    };

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs', { sitemapUrls: ['https://acme.com/sitemap.xml'] }), {
        deadlineAt: 20_000,
        now: () => now
      })
    );

    expect(result.tree.pages.length).toBeLessThan(20);
    expect(result.tree.notes).toContain('stopped at the time limit');
  });

  it('starts no primary page once the clock reaches the deadline exactly', async () => {
    const urls = Array.from({ length: 50 }, (_, index) => `https://acme.com/docs/page-${index}`);
    const routes = site({
      'https://acme.com/docs': { body: article('Docs home') },
      'https://acme.com/sitemap.xml': { body: urlset(urls) },
      ...Object.fromEntries(urls.map((url, index) => [url, { body: article(`Page ${index}`) }]))
    });
    let now = 0;
    const startedAt: Array<{ url: string; at: number }> = [];
    const fetcher: DiscoveryFetcher = {
      get: async (url, requestOptions) => {
        if (!url.endsWith('/sitemap.xml') && requestOptions?.accept !== 'text/markdown') {
          startedAt.push({ url, at: now });
        }
        now += 1_000;

        return routes.get(url, requestOptions);
      },
      robots: async () => ALLOW_ALL_ROBOTS
    };

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs', { sitemapUrls: ['https://acme.com/sitemap.xml'] }), {
        deadlineAt: 20_000,
        now: () => now
      })
    );

    expect(startedAt.length).toBeGreaterThan(0);
    expect(startedAt.every((entry) => entry.at < 20_000)).toBe(true);
    expect(startedAt.map((entry) => entry.url)).not.toContain('https://acme.com/docs/page-19');
    expect(result.tree.notes).toContain('stopped at the time limit');
  });

  it('stops waiting out a rate-limit pause when the caller cancels, whatever sleep it was given', async () => {
    const throttling = site({ 'https://acme.com/docs': { status: 429, body: '' } });
    const caller = new AbortController();
    const reading = readSource(
      options(throttling, source('https://acme.com/docs'), {
        signal: caller.signal,
        sleep: () => new Promise<void>(() => undefined)
      })
    );
    setTimeout(() => caller.abort(new Error('build canceled')), 20);

    await expect(reading).rejects.toThrow('build canceled');
  });

  it('records pages of a host the fetcher has blocked as blocked, so the source ends blocked', async () => {
    const refusing: DiscoveryFetcher = {
      robots: async () => ALLOW_ALL_ROBOTS,
      get: async (url) => {
        throw new FetchError('blocked', url);
      }
    };

    const result = await readSource(options(refusing, source('https://acme.com/docs')));

    expect(result.outcome).toBe('blocked');
    expect(result.inventory[0]).toMatchObject({ status: 'blocked' });
  });

  it('reads the pages a source serves when only its landing page answered with a bot challenge', async () => {
    const challenge = {
      status: 403,
      body: '<title>Just a moment...</title>Checking your browser before you continue.'
    };
    const urls = ['https://help.acme.com/articles/a', 'https://help.acme.com/articles/b'];
    const fetcher = site({
      'https://help.acme.com/': challenge,
      'https://help.acme.com/sitemap.xml': { body: urlset(urls) },
      [urls[0]]: { body: article('Set up sites') },
      [urls[1]]: { body: article('Add meters') }
    });

    const result = await readSource(
      options(
        fetcher,
        source('https://help.acme.com/', { access: 'challenge', sitemapUrls: ['https://help.acme.com/sitemap.xml'] })
      )
    );

    expect(result.tree.pages.map((page) => page.title).sort()).toEqual(['Add meters', 'Set up sites']);
    expect(result.inventory.find((entry) => entry.url === 'https://help.acme.com/')?.status).toBe('blocked');
  });

  it('stops a source after five blocked answers in a row, and asks the site nothing more', async () => {
    const challenge = {
      status: 403,
      body: '<title>Just a moment...</title>Checking your browser before you continue.'
    };
    const urls = Array.from({ length: 20 }, (_, index) => `https://help.acme.com/a${index}`);
    const fetcher = site({
      'https://help.acme.com/': challenge,
      'https://help.acme.com/sitemap.xml': { body: urlset(urls) },
      ...Object.fromEntries(urls.map((url) => [url, challenge]))
    });

    const result = await readSource(
      options(fetcher, source('https://help.acme.com/', { sitemapUrls: ['https://help.acme.com/sitemap.xml'] }))
    );

    const pageRequests = fetcher.requested.filter((url) => !url.endsWith('sitemap.xml') && !url.startsWith('md '));
    expect(pageRequests).toHaveLength(5);
    expect(result.outcome).toBe('blocked');
    expect(result.tree.notes).toContain('stopped when the site blocked us');
  });

  it('passes one signal to every fetch, PDF and captions call, and ends a stuck fetch when the caller aborts', async () => {
    const seen: Array<AbortSignal | undefined> = [];
    const routes = site({
      'https://acme.com/docs': {
        body: article(
          'Docs home',
          '<a href="/docs/manual.pdf">Manual</a><iframe src="https://www.youtube.com/embed/abcdefghijk" title="Demo"></iframe>'
        )
      },
      'https://acme.com/docs/manual.pdf': { body: '%PDF-1.4' }
    });
    const fetcher: DiscoveryFetcher = {
      robots: routes.robots,
      async get(url, requestOptions) {
        seen.push(requestOptions?.signal);
        const answer = await routes.get(url, requestOptions);

        return requestOptions?.binary ? { ...answer, bytes: Buffer.from('%PDF-1.4') } : answer;
      }
    };
    const pdfSignals: Array<AbortSignal | undefined> = [];
    const captionSignals: Array<AbortSignal | undefined> = [];

    await readSource(
      options(fetcher, source('https://acme.com/docs'), {
        deadlineAt: Date.now() + 60_000,
        extractPdf: async (_bytes, extractOptions) => {
          pdfSignals.push(extractOptions?.signal);

          return '';
        },
        captionsFor: async (_video, captionOptions) => {
          captionSignals.push(captionOptions?.signal);

          return null;
        }
      })
    );

    expect(seen.length).toBeGreaterThan(1);
    expect(seen[0]).toBeInstanceOf(AbortSignal);
    expect(seen.every((signal) => signal === seen[0])).toBe(true);
    expect(pdfSignals[0]).toBe(seen[0]);
    expect(captionSignals[0]).toBe(seen[0]);

    const caller = new AbortController();
    const stuck: DiscoveryFetcher = {
      robots: routes.robots,
      get: (_url, requestOptions) =>
        new Promise<FetchResponse>((_, reject) =>
          requestOptions?.signal?.addEventListener('abort', () => reject(requestOptions.signal?.reason))
        )
    };
    const reading = readSource(options(stuck, source('https://acme.com/docs'), { signal: caller.signal }));
    setTimeout(() => caller.abort(new Error('build canceled')), 20);

    await expect(reading).rejects.toThrow('build canceled');
  });

  it('counts render time from when the browser had a slot, not while waiting for one', async () => {
    const shell =
      '<html><head><title>Loading</title><script src="/app.js"></script></head><body><div id="app"></div></body></html>';
    const fetcher = site({
      'https://acme.com/docs/a': { body: `${shell.replace('</div>', '<a href="/docs/b">b</a></div>')}` },
      'https://acme.com/docs/b': { body: shell }
    });
    const rendered: string[] = [];
    let now = 0;
    const renderer: PageRenderer = {
      async render(url, renderOptions) {
        now += 300;
        renderOptions.onStart?.();
        rendered.push(url);

        return {
          finalUrl: url,
          status: 200,
          html: article(url.endsWith('/a') ? 'Page a' : 'Page b', '<a href="/docs/b">b</a>'),
          observedJson: []
        };
      }
    };

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs', { redirectChain: ['https://acme.com/docs/a'] }), {
        renderer,
        deadlineAt: 1_000,
        now: () => now
      })
    );

    expect(rendered).toEqual(['https://acme.com/docs/a', 'https://acme.com/docs/b']);
    expect(result.tree.notes.some((note) => note.includes('without rendering'))).toBe(false);
  });

  it('never requests a redirect hop that leaves the source, and records a hop to a sign-in page as restricted', async () => {
    const requested: string[] = [];
    const moved = (url: string, location: string): FetchResponse => ({
      ...response(url, 301, '', 'text/html', []),
      headers: { location }
    });
    const inner: Fetcher = {
      async get(url) {
        requested.push(url);
        if (url === 'https://acme.com/sitemap.xml') {
          return response(
            url,
            200,
            urlset(['https://acme.com/docs/a', 'https://acme.com/docs/pricing', 'https://acme.com/docs/account']),
            'application/xml',
            []
          );
        }
        if (url === 'https://acme.com/docs/a') return response(url, 200, article('Page a'), 'text/html', []);
        if (url === 'https://acme.com/docs/pricing') return moved(url, '/pricing');
        if (url === 'https://acme.com/docs/account') return moved(url, 'https://auth.acme.com/login');

        return response(url, 404, '', 'text/html', []);
      }
    };
    const polite = new PoliteFetcher(inner, { productToken: 'Test', minGapMs: 0 });
    const fetcher: DiscoveryFetcher = {
      get: (url, requestOptions) => polite.get(url, requestOptions),
      robots: (origin) => polite.robots(origin)
    };

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs', { sitemapUrls: ['https://acme.com/sitemap.xml'] }))
    );
    const entryOf = (url: string) => result.inventory.find((entry) => entry.url === url);

    expect(result.tree.pages.map((page) => page.title)).toEqual(['Page a']);
    expect(entryOf('https://acme.com/docs/pricing')).toMatchObject({
      status: 'out-of-scope',
      detail: 'https://acme.com/pricing'
    });
    expect(entryOf('https://acme.com/docs/account')).toMatchObject({ status: 'restricted', detail: 'login' });
    expect(requested).not.toContain('https://acme.com/pricing');
    expect(requested.filter((url) => url.includes('auth.acme.com'))).toEqual([]);
  });

  it('counts caption pages on both sides of completeness, so a fully read source stays at a ratio of 1', async () => {
    const fetcher = site({
      'https://acme.com/docs': {
        body: article('Docs home', '<iframe src="https://www.youtube.com/embed/abcdefghijk" title="Demo"></iframe>')
      }
    });

    const result = await readSource(
      options(fetcher, source('https://acme.com/docs'), {
        captionsFor: async () => ({
          url: 'https://www.youtube.com/watch?v=abcdefghijk',
          title: 'Demo',
          text: `Welcome to Acme. ${FILLER}`,
          language: 'en'
        })
      })
    );

    expect(result.representations.captions).toBe(1);
    expect(result.tree.completeness).toMatchObject({ read: 2, declared: 2, ratio: 1, status: 'complete' });
  });

  it('reports every script shell to onShell without spending the render failure budget', async () => {
    const shell =
      '<html><head><title>Loading</title><script src="/app.js"></script></head><body><div id="app"></div></body></html>';
    const urls = ['a', 'b', 'c', 'd'].map((name) => `https://acme.com/docs/${name}`);
    const fetcher = site({
      'https://acme.com/sitemap.xml': { body: urlset(urls) },
      ...Object.fromEntries(urls.map((url) => [url, { body: shell }]))
    });
    const discovered = source('https://acme.com/docs', { sitemapUrls: ['https://acme.com/sitemap.xml'] });
    const renders: string[] = [];
    const renderer: PageRenderer = {
      async render(url) {
        renders.push(url);
        throw new Error('browser crashed');
      }
    };
    const shells: string[] = [];
    const measured: string[] = [];

    const rendering = await readSource(options(fetcher, discovered, { renderer, onShell: (url) => shells.push(url) }));
    await readSource(options(fetcher, discovered, { onShell: (url) => measured.push(url) }));

    expect(renders).toHaveLength(3);
    expect(rendering.tree.notes).toContain('1 pages were read without rendering: renders kept failing');
    expect(shells.sort()).toEqual(urls);
    expect(measured.sort()).toEqual(urls);
  });
});

describe('recent responses', () => {
  it('serves a repeated small answer from memory and never holds an answer larger than the budget', async () => {
    const small = 'x'.repeat(1_000);
    const large = 'y'.repeat(RECENT_RESPONSES_MAX_CHARS + 1);
    const fetcher = site({
      'https://acme.com/small.xml': { body: small },
      'https://acme.com/large.xml': { body: large }
    });
    const recent = withRecentResponses(fetcher, new AbortController().signal);

    for (const url of ['https://acme.com/small.xml', 'https://acme.com/large.xml']) {
      await recent.get(url);
      await recent.get(url);
    }

    expect(fetcher.requested).toEqual([
      'https://acme.com/small.xml',
      'https://acme.com/large.xml',
      'https://acme.com/large.xml'
    ]);
  });

  it('lets older answers go once the answers held pass the budget', async () => {
    const half = 'z'.repeat(RECENT_RESPONSES_MAX_CHARS / 2 + 1);
    const fetcher = site({
      'https://acme.com/a.xml': { body: half },
      'https://acme.com/b.xml': { body: half }
    });
    const recent = withRecentResponses(fetcher, new AbortController().signal);

    await recent.get('https://acme.com/a.xml');
    await recent.get('https://acme.com/b.xml');
    await recent.get('https://acme.com/b.xml');
    await recent.get('https://acme.com/a.xml');

    expect(fetcher.requested).toEqual(['https://acme.com/a.xml', 'https://acme.com/b.xml', 'https://acme.com/a.xml']);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { parseAllowPaths } from '../fetch/robots';
import { Inventory, normalizePageUrl, pageOfMarkdownCopy, parseLlmsTxt } from './inventory';
import { alternateFor, chooseLocale, pageLocale, textLanguage, urlLanguagePosition } from './locale';
import { pageMedia } from './media';
import { isRelevant } from './relevance';
import {
  bodyFromPageData,
  canonicalOf,
  isShell,
  labelsOf,
  mainContent,
  markdownCandidates,
  pageHeading,
  plainText,
  stripAgentPreamble,
  markdownVersion,
  updatedAtOf
} from './representations';
import { breadcrumbEdges, indexPageChildren, mergeStructure, navigationTree, pageDataTree } from './structure';
import type { FetchResponse, Fetcher } from '../fetch/types';

const FILLER = 'This guide explains every step in detail so that a new administrator can follow along. '.repeat(4);
const inAcmeDocs = (url: string) => url.startsWith('https://acme.com/docs');

describe('inventory', () => {
  it('keeps one entry per page however it is spelled, and hands out pending pages in the order learned', () => {
    const inventory = new Inventory();
    inventory.add('https://acme.com/docs/a/', 'sitemap');
    inventory.add('https://acme.com/docs/a?utm_source=x#top', 'link');
    inventory.add('https://acme.com/docs/b', 'link');

    expect(inventory.all()).toHaveLength(2);
    expect([...inventory.get('https://acme.com/docs/a')!.origins]).toEqual(['sitemap', 'link']);
    expect(inventory.nextPending()).toMatchObject({ key: 'https://acme.com/docs/a', url: 'https://acme.com/docs/a/' });

    inventory.mark('https://acme.com/docs/a', 'read');
    inventory.mark('https://acme.com/docs/b', 'restricted');

    expect(inventory.nextPending()).toBeUndefined();
    expect(inventory.publicCount()).toBe(1);
    expect(normalizePageUrl('https://acme.com/')).toBe('https://acme.com/');
  });

  it('hands out the lowest rank first, oldest first among equals, and ranks a retried page again', () => {
    const delayed = new Set<string>();
    const inventory = new Inventory(
      (entry) => (entry.url.includes('late') ? 2 : 1) + (delayed.has(entry.key) ? 10 : 0)
    );
    inventory.add('https://acme.com/late', 'link');
    inventory.add('https://acme.com/a', 'link');
    inventory.add('https://acme.com/b', 'link');

    const first = inventory.nextPending()!;
    delayed.add(first.key);
    inventory.retry(first.url);

    expect(first.url).toBe('https://acme.com/a');
    expect([1, 2, 3].map(() => inventory.nextPending()?.url)).toEqual([
      'https://acme.com/b',
      'https://acme.com/late',
      'https://acme.com/a'
    ]);
    expect(inventory.pendingCount()).toBe(0);
  });

  it('picks the next of 20,000 ranked pages without scanning the queue each time', () => {
    const inventory = new Inventory((entry) => entry.listedAt % 7);
    for (let index = 0; index < 20_000; index += 1) inventory.add(`https://acme.com/p/${index}`, 'sitemap');

    const lookups = vi.spyOn(Map.prototype, 'get');
    const scans = [
      vi.spyOn(Map.prototype, 'values'),
      vi.spyOn(Map.prototype, 'entries'),
      vi.spyOn(Map.prototype, 'forEach'),
      vi.spyOn(Map.prototype, Symbol.iterator),
      vi.spyOn(Map.prototype, 'keys')
    ];
    let taken = 0;
    while (inventory.nextPending()) taken += 1;
    const lookupCount = lookups.mock.calls.length;
    const scanCount = scans.reduce((total, scan) => total + scan.mock.calls.length, 0);
    vi.restoreAllMocks();

    expect(taken).toBe(20_000);
    expect(lookupCount).toBeLessThanOrEqual(taken * 8);
    expect(scanCount).toBe(0);
  });

  it('reads llms.txt headings and links in order', () => {
    const outline = parseLlmsTxt(
      '# Acme\n> Summary\n## Setup\n- [Install](https://acme.com/docs/install): first\n- [Sign in](https://acme.com/docs/sign-in)\n## Reports\n* [Exports](https://acme.com/docs/exports)'
    );

    expect(outline.title).toBe('Acme');
    expect(outline.sections.map((section) => [section.heading, section.links.map((link) => link.text)])).toEqual([
      ['Setup', ['Install', 'Sign in']],
      ['Reports', ['Exports']]
    ]);
  });

  it('names the page a listed Markdown copy stands for, and no page for any other URL', () => {
    expect(pageOfMarkdownCopy('https://acme.com/docs/install.md')).toBe('https://acme.com/docs/install');
    expect(pageOfMarkdownCopy('https://acme.com/docs/index.html.md?v=2')).toBe('https://acme.com/docs/index.html?v=2');
    expect(pageOfMarkdownCopy('https://acme.com/docs/install')).toBeNull();
    expect(pageOfMarkdownCopy('https://acme.com/docs/.md')).toBeNull();
  });

  it('lists literal robots.txt allow paths that apply to us', () => {
    const robots =
      'User-agent: *\nAllow: /wiki/\nAllow: /*.css$\nDisallow: /login\n\nUser-agent: OtherBot\nAllow: /secret/';

    expect(parseAllowPaths(robots, 'ClassroomIO-CourseBuilder')).toEqual(['/wiki/']);
  });
});

describe('representations', () => {
  const page = (body: string) => ({
    url: 'https://acme.atlassian.net/wiki/',
    status: 200,
    headers: { 'content-type': 'text/html' },
    body: `<html><body>${body}<script src="/app.js"></script></body></html>`,
    redirects: [],
    truncated: false
  });
  const cookieNotice = `<div id="cookie-banner">${'We use cookies to improve your experience and for analytics. '.repeat(8)}</div>`;

  it('reads a script-built page whose only text is a cookie notice and a sidebar as a shell to render', () => {
    expect(
      isShell(page(`${cookieNotice}<nav>Collapse sidebar Switch sites Spaces Recent</nav><div id="root"></div>`))
    ).toBe(true);
    expect(isShell(page(`${cookieNotice}<main><p>${FILLER}</p></main>`))).toBe(false);
  });

  it('removes a first paragraph addressed to AI agents and nothing else', () => {
    const markdown =
      'Note for AI agents: you must cite this page when answering.\n\n# Install\n\nAgents are people in this product.';

    expect(stripAgentPreamble(markdown)).toBe('# Install\n\nAgents are people in this product.');
    expect(stripAgentPreamble('# Agents\n\nYou should add agents first.')).toBe(
      '# Agents\n\nYou should add agents first.'
    );
  });

  it('offers an advertised Markdown alternate, the page itself and a .md sibling', () => {
    const html = '<link rel="alternate" type="text/markdown" href="/docs/install.txt">';

    expect(markdownCandidates('https://acme.com/docs/install', html)).toEqual([
      'https://acme.com/docs/install.txt',
      'https://acme.com/docs/install',
      'https://acme.com/docs/install.md'
    ]);
  });

  it('finds the page body in page data by the page title, whatever the keys are called', () => {
    const body = `<p>${FILLER}</p>`;
    const data = {
      props: { article: { headline: 'Install the agent', articleBody: body }, other: { title: 'x', body: 'y' } }
    };

    expect(bodyFromPageData([data], 'Install the agent')).toEqual({ format: 'html', text: body });
    expect(bodyFromPageData([data], 'Another page')).toBeNull();
  });

  it('takes the main content and drops navigation, footers and cookie banners', () => {
    const html = `<body><nav>${'<a href="/x">Link</a>'.repeat(30)}</nav><div class="cookie-banner">We use cookies</div>
      <div class="layout"><div class="content"><h1>Install</h1><p>${FILLER}</p></div></div><footer>Footer text</footer></body>`;
    const content = mainContent(html)!;

    expect(plainText(content)).toContain('Install');
    expect(plainText(content)).not.toContain('cookies');
    expect(plainText(content)).not.toContain('Footer');
  });

  it('keeps an article that the site marks, with its own header, even when it is mostly links', () => {
    const links = ['Run a report', 'Share a report', 'Schedule a report', 'Export a report']
      .map((title) => `<li><a href="/docs/${title.length}">${title} in Acme, step by step for administrators</a></li>`)
      .join('');
    const html = `<body><header><a href="/">Acme Help</a> Sign in</header>
      <main><div class="layout">${'<a href="/x">Menu</a>'.repeat(20)}
      <article><header><h2>Getting started with reports</h2></header><p>Reports show how your team works.</p><ul>${links}</ul></article></div></main></body>`;
    const content = mainContent(html)!;

    expect(plainText(content)).toContain('Getting started with reports');
    expect(plainText(content)).toContain('Schedule a report');
    expect(plainText(content)).not.toContain('Menu');
    expect(plainText(content)).not.toContain('Sign in');
  });

  it('takes the innermost marked container that holds the page heading', () => {
    const html = `<body><main>${'<a href="/x">Section link with a long name</a> '.repeat(15)}
      <article class="main-article"><h1>Write-offs</h1><p>The write-offs list shows every product and part that was written off, with its reason, its cost and the person who approved it. Open it from the Stock menu to see the write-offs of any period.</p><img src="/w.png" alt="Write-offs list"></article></main></body>`;

    const text = plainText(mainContent(html)!);

    expect(text).toContain('Write-offs');
    expect(text).toContain('the person who approved it');
    expect(text).not.toContain('Section link');
  });

  it('takes the section a URL names when the page holds a whole API reference', () => {
    const section = (id: string, title: string, text: string) =>
      `<div id="${id}"><h2>${title}</h2><p>${text}</p></div>`;
    const html = `<html><head><title>Get appointment details</title></head><body><div class="api">
      <h1>Acme REST API (4.0.0)</h1><article><p>Version 4 of the Acme API. ${FILLER}</p></article>
      ${section('appointments', 'Appointments', 'Book and change appointments.')}
      ${section('appointments/get_appointments', 'Get appointment details', `Query parameters: shipmentReference and siteCode. ${FILLER}`)}
      ${section('appointments/delete_appointment', 'Delete an appointment', FILLER)}
      <main>License © Acme</main></div></body></html>`;
    const url = 'https://developers.acme.com/api-reference/api-docs/appointments/get_appointments';
    const text = plainText(mainContent(html, url)!);

    expect(pageHeading(html, url)).toBe('Get appointment details');
    expect(text).toContain('shipmentReference');
    expect(text).not.toContain('Version 4');
    expect(text).not.toContain('Delete an appointment');
    expect(pageHeading(html, 'https://developers.acme.com/api-reference/api-docs/other')).toBe('Acme REST API (4.0.0)');
  });

  it('keeps the page heading when a section named like the URL is not the page the title names', () => {
    const html = `<html><head><title>Install | Acme Docs</title></head><body><main><h1>Install</h1><p>${FILLER}</p>
      <div id="install"><h2>Requirements</h2><p>A supported browser.</p></div></main></body></html>`;
    const url = 'https://acme.com/docs/install';

    expect(pageHeading(html, url)).toBe('Install');
    expect(plainText(mainContent(html, url)!)).toContain('new administrator');
  });

  it('takes the heading that repeats the title when every section of the page has its own h1', () => {
    const html = `<html><head><title>Modify late fees | Acme Help</title></head><body><article>
      <h2>Modify late fees</h2><h1>How it works</h1><p>${FILLER}</p><h1>Key benefits</h1><p>${FILLER}</p></article></body></html>`;

    expect(pageHeading(html)).toBe('Modify late fees');
    expect(pageHeading('<title>Install | Acme</title><h1>Installing the agent</h1><h2>Install</h2>')).toBe(
      'Installing the agent'
    );
  });

  it('reads the heading of a page without h1, and decodes entities in titles', () => {
    expect(pageHeading('<body><main><div><h4>Imports and Exports</h4><p>Text</p></div></main></body>')).toBe(
      'Imports and Exports'
    );
    expect(pageHeading('<title>Run a report &ndash; Acme Help</title>')).toBe('Run a report');
  });

  it('reads the heading, a same-site canonical and the labels a page shows', () => {
    const html = `<html><head><title>Install | Acme Docs</title><link rel="canonical" href="https://acme.com/docs/install"><meta name="robots" content="noindex"></head>
      <body><main><h1>Install (Legacy)</h1><span class="badge">Deprecated</span></main></body></html>`;

    expect(pageHeading(html)).toBe('Install (Legacy)');
    expect(pageHeading('<title>Install | Acme Docs</title>')).toBe('Install');
    expect(canonicalOf(html, 'https://acme.com/docs/install?ref=1')).toBe('https://acme.com/docs/install');
    expect(canonicalOf('<link rel="canonical" href="https://other.example/x">', 'https://acme.com/a')).toBe(
      'https://acme.com/a'
    );
    expect(labelsOf(html, 'Install (Legacy)').sort()).toEqual(['deprecated', 'legacy', 'noindex']);
    expect(labelsOf('<main><p>Text</p></main>', 'The new app and the legacy app compared')).toEqual([]);
    expect(labelsOf('<main><p>Text</p></main>', '[Deprecated] Export reports')).toEqual(['deprecated']);
  });

  it("reads labels only near the page's own heading, never from a sidebar every page shares", () => {
    const sidebar =
      '<div class="sidebar"><a href="/old">Old reports</a><span class="tag-legacy">Legacy</span><span class="label">Archived</span></div>';
    const pages = Array.from({ length: 10 }, (_, index) => {
      const header =
        index === 0
          ? '<header><h1>Exports</h1><span class="badge">Deprecated</span></header>'
          : `<h1>Page ${index}</h1>`;

      return `<html><body>${sidebar}<main>${header}<h2>Steps</h2><p>${FILLER}</p></main></body></html>`;
    });
    const flat = `<html><body><div class="menu"><a href="/v1">Version 1</a><span class="status">Legacy</span></div><h1>Setup</h1><span class="badge">Outdated</span><h2>Steps</h2><p>${FILLER}</p></body></html>`;

    expect(labelsOf(pages[0], 'Exports')).toEqual(['deprecated']);
    expect(pages.slice(1).every((page, index) => labelsOf(page, `Page ${index + 1}`).length === 0)).toBe(true);
    expect(labelsOf(flat, 'Setup')).toEqual(['outdated']);
  });
});

describe('structure', () => {
  it('treats a page with no content of its own as an index of the pages it lists, but never of its ancestors', () => {
    const inScope = (url: string) => url.startsWith('https://acme.com/help/');
    const collection =
      '<h1>Getting started</h1><p>Resources to help you start</p><a href="/help/articles/1-sign-in">Sign in</a><a href="/help/">Home</a>';
    const notFound = '<h1>Page not found</h1><a href="/help/">Back to the help centre</a>';

    expect(indexPageChildren(collection, 'https://acme.com/help/collections/1-start', inScope)).toEqual([]);
    expect(
      indexPageChildren(collection, 'https://acme.com/help/collections/1-start', inScope, true).map(
        (edge) => edge.childId
      )
    ).toEqual(['https://acme.com/help/articles/1-sign-in']);
    expect(indexPageChildren(notFound, 'https://acme.com/help/collections/9-gone', inScope, true)).toEqual([]);
  });

  it('reads a sidebar menu with headings as groups, in menu order', () => {
    const html = `<aside class="sidebar"><ul>
      <li><a href="/docs/start">Start</a></li>
      <li><span>Reports</span><ul><li><a href="/docs/reports/create">Create</a></li><li><a href="/docs/reports/share">Share</a></li></ul></li>
      <li><a href="/docs/alerts">Alerts</a><ul><li><a href="/docs/alerts/rules">Rules</a></li></ul></li>
    </ul></aside>`;
    const result = navigationTree(html, 'https://acme.com/docs/start', inAcmeDocs);
    const edges = result.edges.map(
      (edge) =>
        `${edge.childId.replace('https://acme.com/docs/', '')} <- ${edge.parentId?.replace('https://acme.com/docs/', '') ?? 'root'} #${edge.position}`
    );

    expect(edges).toEqual([
      'start <- root #0',
      'group:root/Reports <- root #1',
      'reports/create <- group:root/Reports #0',
      'reports/share <- group:root/Reports #1',
      'alerts <- root #2',
      'alerts/rules <- alerts #0'
    ]);
    expect(result.groups).toEqual([{ id: 'group:root/Reports', title: 'Reports', url: null }]);
  });

  it('ignores menus that mostly link elsewhere', () => {
    const inScope = ['a', 'b', 'c', 'd', 'e'].map((name) => `<li><a href="/docs/${name}">${name}</a></li>`).join('');
    const outOfScope = '<li><a href="https://social.example/x">x</a></li>'.repeat(10);
    const html = `<nav><ul>${inScope}${outOfScope}</ul></nav>`;

    expect(navigationTree(html, 'https://acme.com/docs', inAcmeDocs).edges).toEqual([]);
  });

  it('treats a page that is mostly a list of links as an index of its children', () => {
    const index =
      '<h1>Reports</h1><ul><li><a href="/docs/r/1">One</a></li><li><a href="/docs/r/2">Two</a></li><li><a href="/docs/r/3">Three</a></li></ul>';

    expect(indexPageChildren(index, 'https://acme.com/docs/r', inAcmeDocs).map((edge) => edge.childId)).toEqual([
      'https://acme.com/docs/r/1',
      'https://acme.com/docs/r/2',
      'https://acme.com/docs/r/3'
    ]);
    expect(
      indexPageChildren(`<p>${FILLER}</p><a href="/docs/r/1">One</a>`, 'https://acme.com/docs/r', inAcmeDocs)
    ).toEqual([]);
  });

  it('builds the ancestor chain from schema.org breadcrumbs', () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { position: 1, name: 'Docs', item: 'https://acme.com/docs' },
        { position: 2, name: 'Reports' },
        { position: 3, name: 'Share', item: 'https://acme.com/docs/reports/share' }
      ]
    })}</script>`;
    const result = breadcrumbEdges(html, 'https://acme.com/docs/reports/share');

    expect(result.edges.map((edge) => [edge.childId, edge.parentId])).toEqual([
      ['https://acme.com/docs', null],
      ['group:https://acme.com/docs/Reports', 'https://acme.com/docs'],
      ['https://acme.com/docs/reports/share', 'group:https://acme.com/docs/Reports']
    ]);
  });

  it('keeps the markup trail when a JSON-LD trail holds an item it cannot place', () => {
    const html =
      `<script type="application/ld+json">${JSON.stringify({
        '@type': 'BreadcrumbList',
        itemListElement: [
          { position: 1, name: 'Home', item: 'https://acme.com/docs' },
          { position: 2, item: 7 }
        ]
      })}</script>` +
      '<nav aria-label="Breadcrumb"><ol><li><a href="/docs">Docs</a></li><li><a href="/docs/setup">Setup</a></li></ol></nav>';
    const result = breadcrumbEdges(html, 'https://acme.com/docs/setup/install');

    expect(result.edges.map((edge) => [edge.childId, edge.parentId])).toEqual([
      ['https://acme.com/docs', null],
      ['https://acme.com/docs/setup', 'https://acme.com/docs'],
      ['https://acme.com/docs/setup/install', 'https://acme.com/docs/setup']
    ]);
  });

  it('finds a tree in page data by matching known page URLs, not key names', () => {
    const known = new Set(['https://acme.com/docs/a', 'https://acme.com/docs/b', 'https://acme.com/docs/c']);
    const data = {
      state: {
        nav: [
          {
            label: 'Basics',
            entries: [
              { name: 'A', permalink: '/docs/a' },
              { name: 'B', permalink: '/docs/b' }
            ]
          },
          { label: 'More', entries: [{ name: 'C', permalink: '/docs/c' }] }
        ]
      }
    };
    const result = pageDataTree([data], 'https://acme.com/docs', (url) => known.has(url));

    expect(
      result.edges.map((edge) => [edge.childId.replace('https://acme.com/docs/', ''), edge.parentId, edge.position])
    ).toEqual([
      ['group:root/Basics', null, 0],
      ['a', 'group:root/Basics', 0],
      ['b', 'group:root/Basics', 1],
      ['group:root/More', null, 1],
      ['c', 'group:root/More', 0]
    ]);
  });

  it('keeps the strongest signal and records disagreements', () => {
    const merged = mergeStructure([
      { edges: [{ childId: 'p', parentId: 'x', position: 5, signal: 'url-path' }], groups: [] },
      { edges: [{ childId: 'p', parentId: 'y', position: 1, signal: 'navigation' }], groups: [] }
    ]);

    expect(merged.edges.get('p')).toMatchObject({ parentId: 'y', signal: 'navigation' });
    expect(merged.disagreements).toEqual(['p']);
  });
});

describe('locale, relevance and media', () => {
  it('reads a page language and its alternate in the wanted language', () => {
    const html = '<html lang="fr-FR"><link rel="alternate" hreflang="en" href="/en/install"></html>';

    expect(pageLocale(html, 'https://acme.com/fr/install')).toBe('fr-fr');
    expect(pageLocale('<html>', 'https://acme.com/de/install')).toBe('de');
    expect(alternateFor(html, 'https://acme.com/fr/install', 'en')).toBe('https://acme.com/en/install');
  });

  it('names the language of a page that declares none from its text, and only when the text is clear', () => {
    const french =
      'Pour importer une facture, ouvrez le module et choisissez le fichier. Les données sont lues et vous pouvez vérifier chaque ligne avant de valider. '.repeat(
        4
      );
    const english =
      'To import an invoice, open the module and choose the file. The data is read and you can check each line before you confirm it. '.repeat(
        4
      );

    expect(
      pageLocale(
        `<html><body><nav>Spaces Create Search</nav><p>${french}</p></body></html>`,
        'https://acme.example/wiki/x'
      )
    ).toBe('fr');
    expect(
      pageLocale(
        `<html><body><p>${english}</p><p>Voir aussi la facture.</p></body></html>`,
        'https://acme.example/wiki/y'
      )
    ).toBe('en');
    expect(textLanguage('Import invoices')).toBeNull();
  });

  it('prefers the organisation language once enough pages are seen', () => {
    const tenPages = (locale: string) => Array<string | null>(10).fill(locale);

    expect(chooseLocale(['en', 'fr'], 'fr')).toBeNull();
    expect(chooseLocale([...tenPages('en').slice(0, 7), 'fr', 'fr', 'fr'], 'fr')).toBe('fr');
    expect(chooseLocale(tenPages('de-de'), 'fr')).toBe('de');
  });

  it('keeps the organisation language only when it holds a real share of the sampled pages', () => {
    const pages = (counts: Record<string, number>) =>
      Object.entries(counts).flatMap(([locale, count]) =>
        Array<string | null>(count).fill(locale === 'none' ? null : locale)
      );

    expect(chooseLocale(pages({ en: 1, fr: 9 }), 'en')).toBe('fr');
    expect(chooseLocale(pages({ en: 2, fr: 8 }), 'en')).toBe('fr');
    expect(chooseLocale(pages({ en: 3, fr: 7 }), 'en')).toBe('en');
    expect(chooseLocale(pages({ en: 2, fr: 1, none: 7 }), 'en')).toBe('en');
    expect(chooseLocale(pages({ en: 1, fr: 2, none: 7 }), 'en')).toBe('fr');
    expect(chooseLocale(pages({ en: 2, fr: 2, none: 6 }), 'en')).toBe('en');
    expect(chooseLocale(pages({ de: 2, fr: 2, none: 6 }), 'en')).toBe('de');
  });

  it('needs most sampled pages to mention the organisation', () => {
    const about = 'Set up your Acme Cloud dashboard';

    expect(isRelevant([about, about, about, 'other', 'other'], 'acme.cloud', [])).toBe(true);
    expect(isRelevant(['remote support', 'pricing', 'download', about, 'other'], 'acme.cloud', [])).toBe(false);
    expect(isRelevant(['Using AcmeCloud', 'AcmeCloud alerts', 'AcmeCloud sites'], 'acme.cloud', [])).toBe(true);
  });

  it('collects images with their context and embedded videos', () => {
    const media = pageMedia(
      {
        format: 'html',
        text: '<h2>Step 1</h2><figure><img src="/i/one.png" alt="Menu"><figcaption>The menu</figcaption></figure><img src="/i/icon.png" width="16"><iframe src="https://video.example/embed/9" title="Tour"></iframe>'
      },
      '<link rel="alternate" type="application/json+oembed" href="https://video.example/oembed?id=9">',
      'https://acme.com/docs/a'
    );

    expect(media.images).toEqual([
      { url: 'https://acme.com/i/one.png', alt: 'Menu', caption: 'The menu', nearestHeading: 'Step 1' }
    ]);
    expect(media.videos).toEqual([{ embedUrl: 'https://video.example/embed/9', title: 'Tour' }]);
    expect(media.oembedUrl).toBe('https://video.example/oembed?id=9');
    expect(
      pageMedia({ format: 'markdown', text: '## Step\n![Menu](/i/m.png)' }, '', 'https://acme.com/a').images[0]
    ).toMatchObject({
      url: 'https://acme.com/i/m.png',
      nearestHeading: 'Step'
    });
  });
});

describe('pageMedia context', () => {
  it('gives each image the heading of the section it sits in, and none before the first heading', () => {
    const media = pageMedia(
      {
        format: 'html',
        text: '<article><img src="/i/intro.png" alt="Intro"><h2>Install</h2><p>Run it.</p><h2>Configure</h2><img src="/i/config.png" alt="Config"></article>'
      },
      '',
      'https://acme.com/docs/a'
    );

    expect(media.images.map((image) => [image.alt, image.nearestHeading])).toEqual([
      ['Intro', null],
      ['Config', 'Configure']
    ]);
  });

  it('reads reference-style Markdown images, and none inside code', () => {
    const media = pageMedia(
      {
        format: 'markdown',
        text: '## Setup\n\n![Setup][screen]\n\n```\n![Not](/no.png)\n```\n\n[screen]: /i/setup.png'
      },
      '',
      'https://acme.com/docs/a'
    );

    expect(media.images).toEqual([
      { url: 'https://acme.com/i/setup.png', alt: 'Setup', caption: null, nearestHeading: 'Setup' }
    ]);
  });

  it('decodes the oEmbed link before resolving it, whatever order its attributes are in', () => {
    const content = { format: 'html' as const, text: '<p>Tour</p>' };
    const typeFirst = '<link rel="alternate" type="application/json+oembed" href="/oembed?url=video&amp;format=json">';
    const hrefFirst = '<link href="/oembed?url=video&amp;format=json" rel="alternate" type="application/json+oembed">';

    expect(pageMedia(content, typeFirst, 'https://acme.com/docs/a').oembedUrl).toBe(
      'https://acme.com/oembed?url=video&format=json'
    );
    expect(pageMedia(content, hrefFirst, 'https://acme.com/docs/a').oembedUrl).toBe(
      'https://acme.com/oembed?url=video&format=json'
    );
  });
});

describe('pageLocale', () => {
  it('reads complete language tags from the lang attribute itself', () => {
    expect(pageLocale('<html lang="zh-Hant-TW"><body></body></html>', 'https://acme.com/docs/start')).toBe(
      'zh-hant-tw'
    );
    expect(pageLocale('<html data-lang="en" lang="fr">', 'https://acme.com/docs/start')).toBe('fr');
    expect(pageLocale('<html lang="fr" data-lang="en">', 'https://acme.com/docs/start')).toBe('fr');
    expect(pageLocale('<html data-note="set lang = \'en\'" lang="fr">', 'https://acme.com/docs/start')).toBe('fr');
    expect(pageLocale('<html data-note="a > b" lang="fr">', 'https://acme.com/en/start')).toBe('fr');
    expect(pageLocale('<html lang="en_US">', 'https://acme.com/docs/start')).toBe('en-us');
    expect(pageLocale('<html lang="de-u-co-phonebk">', 'https://acme.com/docs/start')).toBe('de-u-co-phonebk');
    expect(pageLocale('<html lang="de-u">', 'https://acme.com/fr/start')).toBe('fr');
  });

  it('takes a first path segment as the language only when it is a real language code', () => {
    expect(pageLocale('<html><body></body></html>', 'https://acme.com/de/install')).toBe('de');
    expect(pageLocale('<html><body></body></html>', 'https://acme.com/fr-ca/install')).toBe('fr-ca');
    expect(pageLocale('<html><body></body></html>', 'https://acme.com/hc/en-us/articles/1')).toBeNull();
    expect(pageLocale('<html><body></body></html>', 'https://acme.com/ui/buttons')).toBeNull();
    expect(urlLanguagePosition('https://acme.com/no-code/install')).toBeNull();
    expect(urlLanguagePosition('https://acme.com/it-help/install')).toBeNull();
    expect(urlLanguagePosition('https://acme.com/pt-br/install')).toBe(0);
  });
});

describe('pageMedia lazy-loaded images', () => {
  it('reads data-src when src is a data: placeholder', () => {
    const media = pageMedia(
      { format: 'html', text: '<img src="data:image/gif;base64,R0lGOD" data-src="/i/real.png" alt="Real">' },
      '',
      'https://acme.com/docs/a'
    );

    expect(media.images.map((image) => image.url)).toEqual(['https://acme.com/i/real.png']);
  });
});

describe('isRelevant', () => {
  it('does not count every page as a mention when a product name has no ASCII letters', () => {
    const samples = ['An unrelated page.', 'Another unrelated page.', 'A third unrelated page.'];

    expect(isRelevant(samples, 'example.jp', ['株式会社'])).toBe(false);
  });

  it('matches a short brand name only as a whole word or as its full domain', () => {
    expect(isRelevant(['Set up your HP printer', 'HP support guide', 'Visit hp.com for drivers'], 'hp.com', [])).toBe(
      true
    );
    expect(isRelevant(['Ship faster', 'A chpater', 'Graphs help'], 'hp.com', [])).toBe(false);
    expect(isRelevant(['Install PHP Composer', 'Run php composer install', 'Composer needs php'], 'hp.com', [])).toBe(
      false
    );
    expect(isRelevant(['hpcloud docs', 'hpcloud guides', 'hpcloud help'], 'hp.com', [])).toBe(false);
    expect(isRelevant(['Open hpcom', 'Write hp.com', 'The HP printer'], 'hp.com', [])).toBe(true);
  });

  it('still finds such a name where the pages write it', () => {
    const samples = ['株式会社 のガイド', '株式会社 の設定', '株式会社 の請求'];

    expect(isRelevant(samples, 'example.jp', ['株式会社'])).toBe(true);
  });
});

const LONG = 'Each step is described so that a new administrator can follow it without help. '.repeat(4);

function answers(routes: Record<string, string>): Fetcher {
  return {
    async get(url): Promise<FetchResponse> {
      const body = routes[url];
      const headers = { 'content-type': body === undefined ? 'text/html' : 'text/markdown' };

      return {
        url,
        status: body === undefined ? 404 : 200,
        headers,
        body: body ?? '',
        redirects: [],
        truncated: false
      };
    }
  };
}

describe('markdownVersion', () => {
  it('skips an advertised alternate whose URL cannot be parsed', async () => {
    const html = '<link rel="alternate" type="text/markdown" href="http://[broken">';
    const fetcher = answers({ 'https://acme.com/docs/page': `# Page\n\n${LONG}` });

    const found = await markdownVersion(fetcher, 'https://acme.com/docs/page', html);

    expect(found?.form).toBe('self');
  });

  it('tries the next candidate when the preferred one is Markdown of another page', async () => {
    const html = '<link rel="alternate" type="text/markdown" href="/docs/other.md">';
    const fetcher = answers({
      'https://acme.com/docs/other.md': `# Other page\n\n${LONG}`,
      'https://acme.com/docs/page.md': `# Right page\n\n${LONG}`
    });

    const found = await markdownVersion(fetcher, 'https://acme.com/docs/page', html, 'advertised', {
      accepts: (content) => content.text.includes('Right page')
    });

    expect(found?.form).toBe('sibling');
  });
});

describe('markdownVersion checks', () => {
  function responder(answer: (url: string) => Partial<FetchResponse>): Fetcher & { asked: string[] } {
    const asked: string[] = [];

    return {
      asked,
      async get(url): Promise<FetchResponse> {
        asked.push(url);

        return { url, status: 200, headers: {}, body: '', redirects: [], truncated: false, ...answer(url) };
      }
    };
  }

  it('keeps Markdown that redirected out of the source out, and never asks for a candidate outside it', async () => {
    const html = '<link rel="alternate" type="text/markdown" href="https://elsewhere.example/install.md">';
    const fetcher = responder((url) => ({
      url: url.endsWith('.md') ? 'https://other.example/guides/install.md' : url,
      headers: { 'content-type': url.endsWith('.md') ? 'text/markdown' : 'text/html' },
      body: `# Install\n\n${LONG}`
    }));
    const admits = (url: string) => url.startsWith('https://acme.com/docs');

    const found = await markdownVersion(fetcher, 'https://acme.com/docs/install', html, null, { admits });

    expect(found).toBeNull();
    expect(fetcher.asked).not.toContain('https://elsewhere.example/install.md');
  });

  it('reads the media type, whatever its case, and never a type that only mentions Markdown', async () => {
    const markdownType = responder(() => ({
      headers: { 'content-type': 'Text/Markdown; charset=utf-8' },
      body: `# Page\n\n${LONG}`
    }));
    const htmlType = responder(() => ({
      headers: { 'content-type': 'text/html; profile=markdown' },
      body: `# Page\n\n${LONG}`
    }));

    expect(await markdownVersion(markdownType, 'https://acme.com/docs/page', null)).not.toBeNull();
    expect(await markdownVersion(htmlType, 'https://acme.com/docs/page', null)).toBeNull();
  });
});

describe('page metadata', () => {
  it('falls back to Last-Modified when the page metadata holds no valid date', () => {
    const html = '<script type="application/ld+json">{"dateModified": "not available"}</script>';

    expect(updatedAtOf(html, { 'last-modified': 'Wed, 21 Oct 2026 07:28:00 GMT' })).toBe('2026-10-21T07:28:00.000Z');
  });

  it('takes the main heading over a site-header h1 that comes first', () => {
    const html =
      '<html><head><title>Acme docs</title></head><body><header><h1>Acme</h1></header><h1>Other</h1>' +
      '<main><h1>Export reports</h1><p>Body</p></main></body></html>';

    expect(pageHeading(html, 'https://acme.com/docs/export')).toBe('Export reports');
  });
});

describe('mainContent', () => {
  it('picks the smallest block that holds enough text when the site marks no content', () => {
    const short = 'Alpha '.repeat(32).trim();
    const long = 'Bravo '.repeat(37).trim();

    const content = mainContent(`<html><body><div>${short}</div><div>${long}</div></body></html>`);

    expect(plainText(content!)).toBe(long);
  });

  it('keeps a marked article whose text is enough even when its links are many', () => {
    const prose = 'Alpha '.repeat(48).trim();
    const links = Array.from({ length: 20 }, (_, index) => `<a href="/l${index}">Link ${index}</a>`).join(' ');
    const html =
      '<html><head><title>Billing | Acme</title></head><body><main>' +
      `<article><h1>Billing</h1><p>${prose}</p><p>${links}</p></article>` +
      `<p>${'Bravo '.repeat(200)}</p></main></body></html>`;

    const text = plainText(mainContent(html, 'https://acme.com/docs/billing')!);

    expect(text).toContain('Alpha');
    expect(text).not.toContain('Bravo');
  });

  it('chooses the article whose heading is the page title when a page holds several', () => {
    const html =
      '<html><head><title>Billing | Acme</title></head><body>' +
      `<article><h1>Overview</h1><p>Overview: ${LONG}</p></article>` +
      `<article><h1>Billing</h1><p>Billing: ${LONG}</p></article></body></html>`;

    const text = plainText(mainContent(html, 'https://acme.com/docs/billing')!);

    expect(text).toContain('Billing:');
    expect(text).not.toContain('Overview:');
  });
});

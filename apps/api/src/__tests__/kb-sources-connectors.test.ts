import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createConfluenceConnector,
  confluenceStorageToParts,
  isConfluenceRestricted
} from '@cio/core/services/kb-sources/confluence';
import {
  createThrottledFetch,
  KB_SOURCE_MAX_DOWNLOAD_BYTES,
  readKbSourceDownload
} from '@cio/core/services/kb-sources/http';
import { buildNotionPageTree, createNotionConnector, notionBlocksToParts } from '@cio/core/services/kb-sources/notion';
import { orderKbSourcePagesParentsFirst } from '@cio/core/services/kb-sources/sync';
import type { KbSourceContentPart, KbSourceDownload, KbSourceSession } from '@cio/core/services/kb-sources/types';

const fixtureDir = path.join(__dirname, 'fixtures/kb-sources');

function fixture(name: string) {
  return readFileSync(path.join(fixtureDir, name), 'utf8');
}

type Route = {
  match: (url: string, init?: RequestInit) => boolean;
  respond: (url: string, init?: RequestInit) => Response;
};

function fakeFetch(routes: Route[]) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const route = routes.find((candidate) => candidate.match(url, init));
    if (!route) return new Response('not found', { status: 404 });

    return route.respond(url, init);
  }) as typeof fetch;

  return { impl, calls };
}

const json = (body: string) => () =>
  new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
const bytes = (contentType: string) => () =>
  new Response(new Uint8Array([1, 2, 3, 4]), { status: 200, headers: { 'content-type': contentType } });

function staticSession(token = 'token-1'): KbSourceSession & { refreshed: number } {
  const session = {
    refreshed: 0,
    accessToken: async () => token,
    refresh: async () => {
      session.refreshed += 1;

      return 'token-2';
    }
  };

  return session;
}

function authHeader(init?: RequestInit) {
  return new Headers(init?.headers).get('authorization');
}

describe('Notion connector', () => {
  const routes: Route[] = [
    { match: (url) => url.endsWith('/v1/search'), respond: json(fixture('notion-search.json')) },
    {
      match: (url) => url.includes('/v1/blocks/page-leave/children'),
      respond: json(fixture('notion-blocks-leave.json'))
    },
    { match: (url) => url.includes('/v1/blocks/b4/children'), respond: json(fixture('notion-blocks-b4.json')) },
    { match: (url) => url.startsWith('https://files.notion-static.test/leave-chart.png'), respond: bytes('image/png') },
    { match: (url) => url.startsWith('https://files.notion-static.test/policy.pdf'), respond: bytes('application/pdf') }
  ];

  it('maps shared pages into containers and a tree, passing through databases and skipping trash', async () => {
    const { impl } = fakeFetch(routes);
    const connector = createNotionConnector(staticSession(), impl);

    const containers = await connector.listContainers();
    expect(containers).toEqual([
      {
        externalId: 'page-handbook',
        name: 'People & Policies',
        url: 'https://app.notion.com/p/page-handbook',
        pageCount: 3
      }
    ]);

    const pages = await connector.listPages(['page-handbook']);
    expect(pages.map((page) => [page.externalId, page.parentExternalId, page.title])).toEqual([
      ['page-handbook', null, 'People & Policies'],
      ['page-leave', 'page-handbook', 'Leave policy'],
      ['page-role-support', 'page-handbook', 'Support lead']
    ]);
    expect(pages[1]!.version).toBe('2026-12-21T08:30:00.000Z');
  });

  it('converts blocks to escaped HTML, images and files, and leaves child pages to their own sync', async () => {
    const { impl, calls } = fakeFetch(routes);
    const connector = createNotionConnector(staticSession(), impl);
    const [, leave] = await connector.listPages(['page-handbook']);

    const parts = await connector.fetchContent(leave!);
    expect(parts.map((part) => part.kind)).toEqual(['html', 'image', 'html', 'file']);

    const firstHtml = (parts[0] as Extract<KbSourceContentPart, { kind: 'html' }>).html;
    expect(firstHtml).toContain('<h2>Annual leave</h2>');
    expect(firstHtml).toContain('<strong>25 days</strong>');
    expect(firstHtml).toContain('<a href="https://example.com/calendar">the calendar</a>');
    expect(firstHtml).toContain('&lt;script&gt;');
    expect(firstHtml).toContain('<ul><li>Ask your lead</li><li>Log it in HR<p>Within a week</p></li></ul>');
    expect(firstHtml).toContain('☑ Read this page');

    const afterImage = (parts[2] as Extract<KbSourceContentPart, { kind: 'html' }>).html;
    expect(afterImage).toContain('💡 Plan ahead');
    expect(afterImage).toContain('<pre><code>echo &lt;leave&gt;</code></pre>');
    expect(afterImage).not.toContain('Sub page');

    const image = parts[1] as Extract<KbSourceContentPart, { kind: 'image' }>;
    expect(image.alt).toBe('Leave chart');
    const download = (await image.download()) as KbSourceDownload | null;
    expect(download?.contentType).toBe('image/png');
    expect(download?.fileName).toBe('leave-chart.png');

    const blockCalls = calls.filter((call) => call.url.includes('/blocks/'));
    expect(blockCalls.every((call) => new Headers(call.init?.headers).get('notion-version') === '2026-03-11')).toBe(
      true
    );
    expect(calls.some((call) => call.url.includes('/blocks/b9/children'))).toBe(false);
  });

  it('refreshes the token once when Notion answers 401', async () => {
    const session = staticSession('expired');
    const { impl } = fakeFetch([
      {
        match: (url, init) => url.endsWith('/v1/search') && authHeader(init) === 'Bearer expired',
        respond: () => new Response('{}', { status: 401 })
      },
      ...routes
    ]);
    const connector = createNotionConnector(session, impl);

    await connector.listContainers();
    expect(session.refreshed).toBe(1);
  });

  it('builds a tree when the parent page is not shared with the integration', () => {
    const tree = buildNotionPageTree([
      {
        object: 'page',
        id: 'orphan',
        last_edited_time: '2026-01-01T00:00:00.000Z',
        parent: { type: 'page_id', page_id: 'not-shared' },
        properties: { title: { type: 'title', title: [{ plain_text: '' }] } }
      }
    ]);
    expect(tree).toEqual([
      expect.objectContaining({
        externalId: 'orphan',
        parentExternalId: null,
        containerExternalId: 'orphan',
        title: 'Untitled'
      })
    ]);
  });
});

describe('Confluence connector', () => {
  const base = 'https://api.atlassian.com/ex/confluence/cloud-1/wiki';
  const routes: Route[] = [
    { match: (url) => url.startsWith(`${base}/api/v2/spaces?`), respond: json(fixture('confluence-spaces.json')) },
    {
      match: (url) => url.startsWith(`${base}/api/v2/spaces/1001/pages`),
      respond: json(fixture('confluence-pages-ops.json'))
    },
    { match: (url) => url.startsWith(`${base}/api/v2/spaces/1002/pages`), respond: json('{"results":[],"_links":{}}') },
    {
      match: (url) => url.startsWith(`${base}/api/v2/pages/2002/attachments`),
      respond: json(fixture('confluence-attachments-2002.json'))
    },
    { match: (url) => url.startsWith(`${base}/download/attachments/2002/isolation.png`), respond: bytes('image/png') },
    {
      match: (url) => url.startsWith(`${base}/download/attachments/2002/checklist.pdf`),
      respond: bytes('application/pdf')
    },
    {
      match: (url) => url.includes('/rest/api/content/2003/restriction'),
      respond: json(fixture('confluence-restriction-closed.json'))
    },
    {
      match: (url) => url.includes('/restriction/byOperation/read'),
      respond: json(fixture('confluence-restriction-open.json'))
    }
  ];
  const site = { cloudId: 'cloud-1', siteUrl: 'https://halden.atlassian.net' };

  it('lists spaces with page counts and keeps the page tree inside the space', async () => {
    const { impl } = fakeFetch(routes);
    const connector = createConfluenceConnector(staticSession(), site, impl);

    const containers = await connector.listContainers();
    expect(containers).toEqual([
      {
        externalId: '1001',
        name: 'Field Operations',
        url: 'https://halden.atlassian.net/wiki/spaces/OPS',
        pageCount: 4
      },
      { externalId: '1002', name: 'Finance', url: 'https://halden.atlassian.net/wiki/spaces/FIN', pageCount: 0 }
    ]);

    const pages = await connector.listPages(['1001']);
    const ordered = orderKbSourcePagesParentsFirst(pages);
    expect(ordered.map((page) => [page.externalId, page.parentExternalId])).toEqual([
      ['2001', null],
      ['2002', '2001'],
      ['2003', '2001'],
      ['2004', '2003']
    ]);
    expect(ordered[1]!.version).toBe('12');
    expect(ordered[1]!.url).toBe('https://halden.atlassian.net/wiki/spaces/OPS/pages/2002/Lockout');
  });

  it('reads read restrictions', async () => {
    const { impl } = fakeFetch(routes);
    const connector = createConfluenceConnector(staticSession(), site, impl);
    const pages = await connector.listPages(['1001']);

    expect(await connector.isRestricted(pages.find((page) => page.externalId === '2003')!)).toBe(true);
    expect(await connector.isRestricted(pages.find((page) => page.externalId === '2002')!)).toBe(false);
    expect(isConfluenceRestricted({ read: { restrictions: { group: { size: 2 } } } })).toBe(true);
  });

  it('converts storage format and downloads attachments with the bearer token', async () => {
    const { impl, calls } = fakeFetch(routes);
    const connector = createConfluenceConnector(staticSession(), site, impl);
    const pages = await connector.listPages(['1001']);
    const parts = await connector.fetchContent(pages.find((page) => page.externalId === '2002')!);

    expect(parts.map((part) => part.kind)).toEqual(['html', 'image', 'html', 'file', 'html']);
    const intro = (parts[0] as Extract<KbSourceContentPart, { kind: 'html' }>).html;
    expect(intro).toContain('<h2>Before you start</h2>');
    expect(intro).toContain('<li>☑ Permit to work is signed</li>');
    expect(intro).toContain('<blockquote><p><strong>Stored energy</strong></p><p>Wait 5 minutes.</p></blockquote>');
    expect(intro).toContain('See the safety page.');
    expect(intro).not.toMatch(/<\/?(ac|ri):/);

    const code = (parts[2] as Extract<KbSourceContentPart, { kind: 'html' }>).html;
    expect(code).toContain('<pre><code>lock --all &lt;points&gt;</code></pre>');

    const image = parts[1] as Extract<KbSourceContentPart, { kind: 'image' }>;
    expect(image.alt).toBe('Isolation diagram');
    const downloaded = (await image.download()) as KbSourceDownload | null;
    expect(downloaded?.fileName).toBe('isolation.png');
    const download = calls.find((call) => call.url.includes('/download/attachments/2002/isolation.png'));
    expect(authHeader(download?.init)).toBe('Bearer token-1');

    const file = parts[3] as Extract<KbSourceContentPart, { kind: 'file' }>;
    expect(file.name).toBe('checklist.pdf');
  });

  it('keeps text from unknown macros and drops empty segments', () => {
    const parts = confluenceStorageToParts(
      '<ac:structured-macro ac:name="expand"><ac:rich-text-body><p>Hidden detail</p></ac:rich-text-body></ac:structured-macro>',
      { attachment: async () => null, url: async () => null }
    );
    expect(parts).toEqual([{ kind: 'html', html: '<p>Hidden detail</p>' }]);
  });
});

describe('throttled fetch', () => {
  it('waits out Retry-After on 429 and then succeeds', async () => {
    const waits: number[] = [];
    let attempt = 0;
    const throttled = createThrottledFetch({
      minIntervalMs: 0,
      sleep: async (ms) => {
        waits.push(ms);
      },
      fetchImpl: (async () => {
        attempt += 1;
        if (attempt === 1) return new Response('', { status: 429, headers: { 'retry-after': '7' } });

        return new Response('ok');
      }) as typeof fetch
    });

    const response = await throttled('https://api.example.test');
    expect(response.status).toBe(200);
    expect(waits).toContain(7000);
  });
});

describe('media downloads', () => {
  it('keeps images nested in Notion columns and toggles as media parts', () => {
    const image = (id: string) => ({
      id,
      type: 'image',
      last_edited_time: '2026-12-01T10:00:00.000Z',
      image: { type: 'external', external: { url: `https://cdn.example.com/${id}.png` }, caption: [] }
    });
    const parts = notionBlocksToParts(
      [
        {
          id: 'cols',
          type: 'column_list',
          children: [{ id: 'col', type: 'column', children: [image('nested')] }]
        },
        {
          id: 'toggle',
          type: 'toggle',
          toggle: { rich_text: [{ plain_text: 'More' }] },
          children: [image('in-toggle')]
        }
      ],
      async () => null
    );

    expect(parts.map((part) => (part.kind === 'html' ? 'html' : `${part.kind}:${part.ref}`))).toEqual([
      'image:nested',
      'html',
      'image:in-toggle'
    ]);
    expect(parts[0]).toMatchObject({ revision: '2026-12-01T10:00:00.000Z' });
  });

  it('stops reading a download that passes the size cap', async () => {
    const declaredTooLarge = new Response('x', {
      headers: { 'content-length': String(KB_SOURCE_MAX_DOWNLOAD_BYTES + 1), 'content-type': 'application/pdf' }
    });
    expect(await readKbSourceDownload(declaredTooLarge, 'big.pdf')).toBe('too_large');

    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += chunk.byteLength;
        controller.enqueue(chunk);
      }
    });
    const undeclared = new Response(endless, { headers: { 'content-type': 'application/pdf' } });
    expect(await readKbSourceDownload(undeclared, 'big.pdf')).toBe('too_large');
    expect(sent).toBeLessThan(KB_SOURCE_MAX_DOWNLOAD_BYTES + 3 * chunk.byteLength);

    const small = new Response('%PDF', { headers: { 'content-type': 'application/pdf' } });
    expect(await readKbSourceDownload(small, 'guide')).toMatchObject({ contentType: 'application/pdf' });
    expect(await readKbSourceDownload(new Response(null, { status: 404 }), 'guide')).toBeNull();
  });
});

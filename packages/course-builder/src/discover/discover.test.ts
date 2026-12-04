import { describe, expect, it } from 'vitest';
import { ALLOW_ALL_ROBOTS, type RobotsRules } from '../fetch/robots';
import { FetchError, type FetchResponse } from '../fetch/types';
import {
  hostCarriesBrand,
  hostOwnership,
  identifiesAsBrand,
  mentionsBrand,
  registrableDomain,
  urlNamesBrand
} from './brand';
import { discoverSources, type DiscoveryFetcher } from './discover';
import { readHomepage } from './homepage';
import { clientRedirectTarget, isBotChallenge, isLoginWall, isLoginUrl } from './page-signals';

interface Route {
  status?: number;
  body?: string;
  headers?: Record<string, string>;
  redirectTo?: string;
}

const LONG_TEXT = 'Learn how to set up dashboards, metrics and reports. '.repeat(20);
const DOCS_SIDEBAR = Array.from({ length: 12 }, (_, index) => `<a href="/docs/topic-${index}">Topic ${index}</a>`).join(
  ''
);

function fakeFetcher(
  routes: Record<string, Route>,
  robots: Record<string, Partial<RobotsRules>> = {}
): DiscoveryFetcher {
  return {
    async get(url) {
      const redirects: string[] = [];
      let current = url;
      let route = routes[current];

      while (route?.redirectTo) {
        redirects.push(current);
        current = route.redirectTo;
        route = routes[current];
      }

      if (!route) throw new FetchError('unreachable', current, 'ENOTFOUND');

      return {
        url: current,
        status: route.status ?? 200,
        body: route.body ?? '',
        headers: route.headers ?? {},
        redirects,
        truncated: false
      };
    },
    async robots(origin) {
      return { ...ALLOW_ALL_ROBOTS, ...robots[origin] };
    }
  };
}

function recording(fetcher: DiscoveryFetcher): { fetcher: DiscoveryFetcher; requested: string[] } {
  const requested: string[] = [];

  return {
    requested,
    fetcher: {
      robots: fetcher.robots,
      get(url, options) {
        requested.push(url);

        return fetcher.get(url, options);
      }
    }
  };
}

function html(title: string, body = LONG_TEXT): string {
  return `<html><head><title>${title}</title></head><body>${body}</body></html>`;
}

function page(body: string, url = 'https://support.acme.com/', status = 200): FetchResponse {
  return { url, status, body, headers: {}, redirects: [], truncated: false };
}

describe('brand checks', () => {
  it('treats only the brand registrable domain as its own', () => {
    expect(hostOwnership('help.acme.co.uk', 'acme.co.uk')).toBe('own');
    expect(hostOwnership('acme.hosted-help.net', 'acme.co.uk')).toBe('foreign');
  });

  it('tells a site named after the brand from one named after someone else', () => {
    expect(identifiesAsBrand(html('Acme Help Center'), 'acme.com')).toBe(true);
    expect(
      identifiesAsBrand('<meta property="og:site_name" content="Acme Docs"><title>Start</title>', 'acme.com')
    ).toBe(true);
    expect(identifiesAsBrand(html('KB', 'Powered by Acme'), 'acme.com')).toBe(false);
    expect(
      identifiesAsBrand('<meta data-name="application-name" content="Acme Docs"><title>Help</title>', 'acme.com')
    ).toBe(false);
    expect(mentionsBrand(html('Log in', '<script>{"tenant":"acmecloud"}</script>'), 'acme.cloud')).toBe(true);
    expect(mentionsBrand(html('Remote support software'), 'acme.com')).toBe(false);
    expect(mentionsBrand(html('Acme-Tools help'), 'acme-tools.com')).toBe(true);
  });

  it('keeps tenants of a shared hosting domain apart', () => {
    expect(registrableDomain('acme.github.io')).toBe('acme.github.io');
    expect(hostOwnership('other.github.io', 'acme.github.io')).toBe('foreign');
  });
});

describe('readHomepage', () => {
  it('labels icon links by their accessible name and resolves links against the document base', () => {
    const signals = readHomepage(
      '<head><base href="/product/"></head><a href="docs/" aria-label="Documentation"> <svg></svg> </a>',
      'https://acme.com/site/index.html'
    );

    expect(signals.links).toEqual([{ url: 'https://acme.com/product/docs/', text: 'Documentation' }]);
  });
});

describe('page signals', () => {
  it('reads a meta refresh target', () => {
    const target = clientRedirectTarget(
      page('<meta http-equiv="refresh" content="0; url=https://acme.hosted-help.net/portal" />')
    );

    expect(target).toBe('https://acme.hosted-help.net/portal');
  });

  it('spots login pages and anti-bot interstitials without knowing who serves them', () => {
    expect(isLoginWall(page(html('Portal'), 'https://acme.hosted-help.net/customer/user/login'))).toBe(true);
    expect(isBotChallenge(page('<title>Just a moment...</title>Checking your browser', undefined, 403))).toBe(true);
    expect(isBotChallenge(page(html('Help'), undefined, 403))).toBe(false);
    expect(isBotChallenge(page(html('Help'), undefined, 200))).toBe(false);
  });
});

describe('discoverSources', () => {
  it('accepts a help site that a guessed subdomain redirects to, when the page there mentions the brand', async () => {
    const fetcher = fakeFetcher({
      'https://acme.cloud/': { body: html('Acme.Cloud') },
      'https://acme.cloud/llms.txt': {
        body: '# Acme\n- [Platform](https://acme.cloud/platform)',
        headers: { 'content-type': 'text/plain' }
      },
      'https://acme.cloud/sitemap-index.xml': { body: '<?xml version="1.0"?><sitemapindex></sitemapindex>' },
      'https://support.acme.cloud/': {
        body: '<meta http-equiv="refresh" content="0; url=https://acmecloud.hosted-help.net/portal" />'
      },
      'https://acmecloud.hosted-help.net/portal': {
        redirectTo: 'https://acmecloud.hosted-help.net/customer/user/login?next=portal'
      },
      'https://acmecloud.hosted-help.net/customer/user/login?next=portal': {
        body: html('Service portal', '<div id="root" data-tenant="acmecloud"></div>')
      }
    });

    const map = await discoverSources('https://acme.cloud', { fetcher, wildcardLabel: 'random-x' });

    expect(map.brandDomain).toBe('acme.cloud');
    expect(map.sources.map((source) => [source.kind, source.url, source.evidence, source.access])).toEqual([
      ['product-site', 'https://acme.cloud/', 'input', 'open'],
      ['help-center', 'https://acmecloud.hosted-help.net/customer/user/', 'redirect-from-own-name', 'login']
    ]);
    expect(map.sources[0].llmsTxtUrl).toBe('https://acme.cloud/llms.txt');
    expect(map.sources[0].sitemapUrls).toEqual(['https://acme.cloud/sitemap-index.xml']);
    expect(map.sources[1].redirectChain).toContain('https://support.acme.cloud/');
    expect(map.skipped.every((entry) => entry.reason === 'unreachable')).toBe(true);
  });

  it('ignores answers from wildcard DNS', async () => {
    const shell = { body: html('Acme app') };
    const fetcher = fakeFetcher({
      'https://acme.com/': { body: html('Acme') },
      'https://help.acme.com/': shell,
      'https://docs.acme.com/': shell,
      'https://random-x.acme.com/': shell
    });

    const map = await discoverSources('https://acme.com/', {
      fetcher,
      probeLabels: ['help', 'docs'],
      wildcardLabel: 'random-x'
    });

    expect(map.sources).toHaveLength(1);
    expect(map.skipped.map((entry) => entry.reason)).toEqual(['wildcard-dns', 'wildcard-dns']);
  });

  it('does not probe for wildcard DNS when no subdomain is guessed', async () => {
    const { fetcher, requested } = recording(
      fakeFetcher({
        'https://acme.com/': { body: html('Acme', `<a href="https://docs.acme.com/">Docs</a>${LONG_TEXT}`) },
        'https://docs.acme.com/': { body: html('Acme docs', LONG_TEXT) }
      })
    );

    const map = await discoverSources('https://acme.com/', {
      fetcher,
      probeLabels: [],
      wildcardLabel: 'random-x'
    });

    expect(map.sources.map((source) => source.url)).toContain('https://docs.acme.com/');
    expect(requested.some((url) => url.includes('random-x'))).toBe(false);
  });

  it('keeps the first entry point of a group when a later one never answers', async () => {
    const inner = fakeFetcher({
      'https://acme.com/': {
        body: html(
          'Acme',
          `<a href="https://docs.acme.com/guide">Docs</a><a href="https://docs.acme.com/start">Docs</a>${LONG_TEXT}`
        )
      },
      'https://docs.acme.com/guide': { body: html('Acme docs', LONG_TEXT) }
    });
    const hanging: DiscoveryFetcher = {
      robots: inner.robots,
      async get(url, options) {
        if (url.startsWith('https://docs.acme.com/start')) return new Promise<FetchResponse>(() => undefined);

        return inner.get(url, options);
      }
    };

    const map = await discoverSources('acme.com', {
      fetcher: hanging,
      probeLabels: [],
      wildcardLabel: 'random-x',
      deadlineMs: 200,
      probeTimeoutMs: 200
    });

    expect(map.sources.map((source) => source.url)).toContain('https://docs.acme.com/');
  });

  it('admits the links of a hub that finished before one that never answers', async () => {
    const inner = fakeFetcher({
      'https://acme.com/': {
        body: html('Acme', `<a href="/support">Support</a><a href="/docs">Docs</a>${LONG_TEXT}`)
      },
      'https://acme.com/docs': {
        body: html('Docs', `<a href="https://ext.example/docs">Documentation</a>${LONG_TEXT}`)
      },
      'https://ext.example/docs': { body: html('External docs', 'External documentation for Acme. '.repeat(20)) }
    });
    const hanging: DiscoveryFetcher = {
      robots: inner.robots,
      async get(url, options) {
        if (url === 'https://acme.com/support') return new Promise<FetchResponse>(() => undefined);

        return inner.get(url, options);
      }
    };

    const map = await discoverSources('acme.com', {
      fetcher: hanging,
      probeLabels: [],
      wildcardLabel: 'random-x',
      deadlineMs: 200,
      probeTimeoutMs: 200
    });

    expect(map.sources.map((source) => source.url)).toContain('https://ext.example/');
  });

  it('holds back a guessed subdomain that names itself after someone else, such as a customer space', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': { body: html('Acme') },
      'https://kb.acme.com/': { body: html('KB', `${LONG_TEXT} Powered by Acme`) },
      'https://docs.acme.com/': { body: html('Acme Developer Docs') },
      'https://random-x.acme.com/': { status: 404, body: html('Not found') }
    });

    const map = await discoverSources('https://acme.com/', {
      fetcher,
      probeLabels: ['kb', 'docs'],
      wildcardLabel: 'random-x'
    });

    expect(map.sources.map((source) => [source.url, source.evidence])).toEqual([
      ['https://acme.com/', 'input'],
      ['https://docs.acme.com/', 'names-itself-after-brand']
    ]);
    expect(map.needsConfirmation.map((source) => [source.url, source.evidence])).toEqual([
      ['https://kb.acme.com/', 'probe-only']
    ]);
  });

  it('skips a redirect to another company whose page never mentions the brand', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': { body: html('Acme') },
      'https://support.acme.com/': { redirectTo: 'https://www.remote-tool.example/' },
      'https://www.remote-tool.example/': { body: html('Remote support software') }
    });

    const map = await discoverSources('https://acme.com/', {
      fetcher,
      probeLabels: ['support'],
      wildcardLabel: 'random-x'
    });

    expect(map.sources.map((source) => source.kind)).toEqual(['product-site']);
    expect(map.skipped).toContainEqual(
      expect.objectContaining({ url: 'https://support.acme.com/', reason: 'off-brand' })
    );
  });

  it('reads help paths linked on the site, including links listed in llms.txt, once per source', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': {
        body: html(
          'Acme',
          `<a href="/docs/getting-started">Docs</a><a href="/docs/api">API</a><a href="/pricing">Pricing</a>${LONG_TEXT}`
        )
      },
      'https://acme.com/llms.txt': {
        body: '# Acme\n- [Help center](https://help.acme-support.example/acme/)',
        headers: { 'content-type': 'text/plain' }
      },
      'https://acme.com/docs/getting-started': { body: html('Getting started', `${DOCS_SIDEBAR}${LONG_TEXT}`) },
      'https://help.acme-support.example/acme/': { body: html('Acme help', `${LONG_TEXT} Acme`) },
      'https://help.acme.com/': { redirectTo: 'https://acme.com/' }
    });

    const map = await discoverSources('https://acme.com/', {
      fetcher,
      probeLabels: ['help'],
      wildcardLabel: 'random-x'
    });

    expect(map.sources.map((source) => [source.kind, source.url, source.evidence])).toEqual([
      ['product-site', 'https://acme.com/', 'input'],
      ['docs', 'https://acme.com/docs', 'linked-from-site'],
      ['help-center', 'https://help.acme-support.example/', 'linked-from-site']
    ]);
    expect(map.skipped).toContainEqual(expect.objectContaining({ reason: 'same-as-homepage' }));
  });

  it('follows a product-site support page to the help centre it links to, without taking the page as a source', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': { body: html('Acme', `<a href="/support">Support</a>${LONG_TEXT}`) },
      'https://acme.com/support': {
        body: html('Support', `<a href="https://kb.acme-help.example/">Visit the knowledge base</a>${LONG_TEXT}`)
      },
      'https://kb.acme-help.example/': { body: html('Acme knowledge base', `${LONG_TEXT} Acme`) }
    });

    const map = await discoverSources('https://acme.com/', { fetcher, probeLabels: [], wildcardLabel: 'random-x' });

    expect(map.sources.map((source) => [source.kind, source.url])).toEqual([
      ['product-site', 'https://acme.com/'],
      ['help-center', 'https://kb.acme-help.example/']
    ]);
    expect(map.skipped).toContainEqual(
      expect.objectContaining({ reason: 'hub-page', url: 'https://acme.com/support' })
    );
  });

  it('keeps a help centre whose landing fills itself in with scripts, for the reader to render', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': { body: html('Acme', `<a href="https://help.acme.com/">Help</a>${LONG_TEXT}`) },
      'https://help.acme.com/': {
        body: '<html><head><title>Acme Help</title><script src="/app.js"></script></head><body><div id="root"></div></body></html>'
      }
    });

    const map = await discoverSources('https://acme.com/', { fetcher, probeLabels: [], wildcardLabel: 'random-x' });

    expect(map.sources.map((source) => source.url)).toContain('https://help.acme.com/');
  });

  it('ignores headlines that merely contain a documentation word, and copies of the homepage on other hosts', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': {
        body: html(
          'Acme',
          `<a href="https://news.example/acme-launch">Acme launches a camera to help fleets avoid collisions</a>` +
            `<a href="https://acme-staging.example.app/">Guides</a>${LONG_TEXT}`
        )
      },
      'https://news.example/acme-launch': { body: html('Acme launches', `${LONG_TEXT} Acme`) },
      'https://acme-staging.example.app/': { body: html('Acme', `${LONG_TEXT} Acme`) }
    });

    const map = await discoverSources('https://acme.com/', { fetcher, probeLabels: [], wildcardLabel: 'random-x' });

    expect(map.sources.map((source) => source.url)).toEqual(['https://acme.com/']);
    expect(map.skipped).toContainEqual(expect.objectContaining({ reason: 'same-as-homepage' }));
  });

  it("finds the organisation's other documentation linked from a help centre, but not the help centre's vendor", async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': { body: html('Acme', `<a href="https://help.acme.com/">Help</a>${LONG_TEXT}`) },
      'https://help.acme.com/': {
        body: html(
          'Acme Help',
          `<a href="https://developers.acme.com/">Developers</a><a href="https://docs.helpdesk-vendor.example/">Docs</a>` +
            `<a href="https://www.youtube.com/@acme">Tutorials</a>${LONG_TEXT}`
        )
      },
      'https://developers.acme.com/': { body: html('Acme developers', `${LONG_TEXT} Acme`) },
      'https://docs.helpdesk-vendor.example/': { body: html('Vendor docs', `${LONG_TEXT} acme`) }
    });

    const map = await discoverSources('https://acme.com/', { fetcher, probeLabels: [], wildcardLabel: 'random-x' });

    expect(map.sources.map((source) => source.url)).toEqual([
      'https://acme.com/',
      'https://help.acme.com/',
      'https://developers.acme.com/'
    ]);
  });

  it('skips a copy of the product site on another host that names the site as its canonical address', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': {
        body: html('Acme', `<a href="https://acme-git-staging.example.app/">Docs</a>${LONG_TEXT}`)
      },
      'https://acme-git-staging.example.app/': {
        body: `<html><head><title>Acme staging</title><link rel="canonical" href="https://acme.com/"></head><body>${LONG_TEXT} Acme</body></html>`
      }
    });

    const map = await discoverSources('https://acme.com/', { fetcher, probeLabels: [], wildcardLabel: 'random-x' });

    expect(map.sources.map((source) => source.url)).toEqual(['https://acme.com/']);
  });

  it('keeps a linked source whose pages are behind an anti-bot interstitial, marked as such', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': { body: html('Acme', `<a href="https://support.acme.com/">Help center</a>${LONG_TEXT}`) },
      'https://support.acme.com/': { status: 403, body: '<title>Just a moment...</title>Verify you are human' }
    });

    const map = await discoverSources('https://acme.com/', { fetcher, probeLabels: [], wildcardLabel: 'random-x' });

    expect(map.sources[1]).toMatchObject({ url: 'https://support.acme.com/', access: 'challenge' });
  });

  it('reads the public paths a login landing allows in its robots.txt', async () => {
    const fetcher = fakeFetcher(
      {
        'https://acme.com/': { body: html('Acme', `<a href="https://support.acme.com/">Support</a>${LONG_TEXT}`) },
        'https://support.acme.com/': {
          body: '<html><head><title>Acme service desk</title></head><body><input type="password"></body></html>'
        },
        'https://support.acme.com/wiki/': { body: html('Acme wiki', `${LONG_TEXT} Acme`) }
      },
      { 'https://support.acme.com': { allowPaths: ['/wiki/'] } }
    );

    const map = await discoverSources('https://acme.com/', { fetcher, probeLabels: [], wildcardLabel: 'random-x' });

    expect(map.sources.map((source) => [source.url, source.access, source.evidence, source.foundVia])).toEqual([
      ['https://acme.com/', 'open', 'input', 'input'],
      ['https://support.acme.com/', 'login', 'linked-from-site', 'site-link'],
      ['https://support.acme.com/wiki/', 'open', 'linked-from-site', 'robots-allow']
    ]);
  });

  it('does not enter allowed paths when the login host refuses AI input', async () => {
    const { fetcher, requested } = recording(
      fakeFetcher(
        {
          'https://acme.com/': { body: html('Acme', `<a href="https://support.acme.com/">Support</a>${LONG_TEXT}`) },
          'https://support.acme.com/': {
            body: '<html><head><title>Acme service desk</title></head><body><input type="password"></body></html>'
          },
          'https://support.acme.com/wiki/': { body: html('Acme wiki', `${LONG_TEXT} Acme`) }
        },
        {
          'https://support.acme.com': {
            allowPaths: ['/wiki/'],
            contentSignals: { 'ai-input': 'no' }
          }
        }
      )
    );

    const map = await discoverSources('https://acme.com/', { fetcher, probeLabels: [], wildcardLabel: 'random-x' });

    expect(map.sources.map((source) => source.url)).toEqual(['https://acme.com/']);
    expect(map.sources.some((source) => source.url.includes('/wiki/'))).toBe(false);
    expect(requested).not.toContain('https://support.acme.com/wiki/');
    expect(map.skipped).toContainEqual(
      expect.objectContaining({ url: 'https://support.acme.com/', reason: 'ai-input-disallowed' })
    );
  });

  it('accepts an allowed section on a login host the organisation owns, though the section never names the brand', async () => {
    const fetcher = fakeFetcher(
      {
        'https://acme.com/': { body: html('Acme', `${LONG_TEXT} <a href="https://acmeco.atlassian.net/">Help</a>`) },
        'https://acmeco.atlassian.net/': {
          body: '<html><head><title>Acme help</title></head><body>Acme <input type="password"></body></html>'
        },
        'https://acmeco.atlassian.net/wiki/': { body: html('Confluence', `${LONG_TEXT}`) }
      },
      { 'https://acmeco.atlassian.net': { allowPaths: ['/wiki/'] } }
    );

    const map = await discoverSources('https://acme.com/', { fetcher, probeLabels: [], wildcardLabel: 'random-x' });

    expect(map.sources.map((source) => source.url)).toContain('https://acmeco.atlassian.net/wiki/');
  });

  it('does not enter allowed paths on a login host found only by guessing', async () => {
    const { fetcher, requested } = recording(
      fakeFetcher(
        {
          'https://acme.com/': { body: html('Acme') },
          'https://support.acme.com/': {
            body: '<html><head><title>Service desk</title></head><body><input type="password"></body></html>'
          },
          'https://support.acme.com/wiki/': { body: html('Wiki', `${LONG_TEXT}`) }
        },
        { 'https://support.acme.com': { allowPaths: ['/wiki/'] } }
      )
    );

    const map = await discoverSources('https://acme.com/', {
      fetcher,
      probeLabels: ['support'],
      wildcardLabel: 'random-x'
    });

    expect(map.sources.map((source) => source.url)).toEqual(['https://acme.com/']);
    expect(map.needsConfirmation.map((source) => source.url)).toEqual(['https://support.acme.com/']);
    expect([...map.sources, ...map.needsConfirmation].some((source) => source.url.includes('/wiki/'))).toBe(false);
    expect(requested).not.toContain('https://support.acme.com/wiki/');
  });

  it('stops when the site opts out of AI input', async () => {
    const fetcher = fakeFetcher(
      { 'https://acme.com/': { body: html('Acme') } },
      { 'https://acme.com': { contentSignals: { 'ai-input': 'no' } } }
    );

    const map = await discoverSources('https://acme.com/', { fetcher, wildcardLabel: 'random-x' });

    expect(map.sources).toEqual([]);
    expect(map.skipped).toEqual([expect.objectContaining({ reason: 'ai-input-disallowed' })]);
  });

  it('does not wait for a guessed subdomain that never answers, and still returns the rest', async () => {
    const inner = fakeFetcher({
      'https://acme.com/': { body: html('Acme') },
      'https://help.acme.com/': { body: html('Acme Help Center') }
    });
    const hanging: DiscoveryFetcher = {
      robots: inner.robots,
      async get(url, options) {
        if (url.startsWith('https://docs.acme.com') || url.startsWith('https://kb.acme.com')) {
          return new Promise<FetchResponse>(() => undefined);
        }

        return inner.get(url, options);
      }
    };
    const startedAt = Date.now();

    const map = await discoverSources('acme.com', { fetcher: hanging, probeTimeoutMs: 80, deadlineMs: 5_000 });

    expect(Date.now() - startedAt).toBeLessThan(1_500);
    expect([...map.sources, ...map.needsConfirmation].some((source) => source.url.includes('help.acme.com'))).toBe(
      true
    );
    expect(map.skipped.some((entry) => entry.detail === 'discovery time limit')).toBe(true);
  });

  it('returns what it has when the whole discovery passes its deadline', async () => {
    const inner = fakeFetcher({ 'https://acme.com/': { body: html('Acme') } });
    const slow: DiscoveryFetcher = {
      robots: inner.robots,
      async get(url, options) {
        if (url === 'https://acme.com/') return inner.get(url, options);

        return new Promise<FetchResponse>(() => undefined);
      }
    };

    const map = await discoverSources('acme.com', { fetcher: slow, probeTimeoutMs: 5_000, deadlineMs: 100 });

    expect(map.sources[0].kind).toBe('product-site');
  });

  it('keeps the homepage and its robots.txt inside the deadline, and ends a homepage that never answers', async () => {
    const inner = fakeFetcher({ 'https://acme.com/': { body: html('Acme') } });
    let homeSignal: AbortSignal | undefined;
    const hanging: DiscoveryFetcher = {
      robots: inner.robots,
      get(_url, options) {
        homeSignal = options?.signal;

        return new Promise<FetchResponse>(() => undefined);
      }
    };
    const silentRobots: DiscoveryFetcher = {
      get: inner.get,
      robots: () => new Promise<RobotsRules>(() => undefined)
    };

    const noHome = await discoverSources('acme.com', { fetcher: hanging, deadlineMs: 50 });
    const noRobots = await discoverSources('acme.com', { fetcher: silentRobots, deadlineMs: 50 });

    expect(noHome.skipped[0]).toMatchObject({ reason: 'unreachable' });
    expect(homeSignal?.aborted).toBe(true);
    expect(noRobots.sources).toEqual([]);
    expect(noRobots.skipped[0]).toMatchObject({ url: 'https://acme.com/', reason: 'unreachable' });
  });

  it('records a site that refuses us as blocked, not unreachable', async () => {
    const refusing: DiscoveryFetcher = {
      robots: async () => ALLOW_ALL_ROBOTS,
      get: async (url) => {
        throw new FetchError('blocked', url);
      }
    };

    const map = await discoverSources('acme.com', { fetcher: refusing });

    expect(map.skipped[0]).toMatchObject({ reason: 'blocked' });
  });

  it('enters the sections a login host allows before single pages, and never its machinery', async () => {
    const fetcher = fakeFetcher(
      {
        'https://acme.com/': { body: html('Acme', `<a href="https://support.acme.com/">Support</a>${LONG_TEXT}`) },
        'https://support.acme.com/': {
          body: '<html><head><title>Acme service desk</title></head><body><input type="password"></body></html>'
        },
        'https://support.acme.com/status': { body: html('Acme status', `${LONG_TEXT} Acme`) },
        'https://support.acme.com/wiki/': { body: html('Acme wiki', `${LONG_TEXT} Acme`) },
        'https://support.acme.com/guides/': { body: html('Acme guides', `${LONG_TEXT} Acme`) }
      },
      {
        'https://support.acme.com': {
          allowPaths: ['/wp-admin/admin-ajax.php', '/api/', '/status', '/assets/', '/wiki/', '/guides/', '/x.php']
        }
      }
    );

    const map = await discoverSources('https://acme.com/', { fetcher, probeLabels: [], wildcardLabel: 'random-x' });

    expect(map.sources.filter((source) => source.foundVia === 'robots-allow').map((source) => source.url)).toEqual([
      'https://support.acme.com/wiki/',
      'https://support.acme.com/guides/',
      'https://support.acme.com/status'
    ]);
  });

  it('keeps a guessed source that a confirmed link also leads to as confirmed', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': { body: html('Acme', `<a href="https://docs.acme.com/">Docs</a>${LONG_TEXT}`) },
      'https://docs.acme.com/': { body: html('Acme Docs', `<a href="https://support.acme.com/">Help</a>${LONG_TEXT}`) },
      'https://support.acme.com/': { redirectTo: 'https://help.acme.com/' },
      'https://help.acme.com/': { body: html('Help Center') }
    });

    const map = await discoverSources('https://acme.com/', {
      fetcher,
      probeLabels: ['help'],
      wildcardLabel: 'random-x'
    });

    expect(map.sources.map((source) => [source.url, source.evidence])).toContainEqual([
      'https://help.acme.com/',
      'linked-from-site'
    ]);
    expect(map.needsConfirmation).toEqual([]);
  });

  it('does not take an input that answers with an error page as the product site', async () => {
    const fetcher = fakeFetcher({ 'https://acme.com/': { status: 404, body: html('Not found') } });

    const map = await discoverSources('https://acme.com/', { fetcher, probeLabels: [], wildcardLabel: 'random-x' });

    expect(map.sources).toEqual([]);
    expect(map.skipped).toContainEqual(expect.objectContaining({ url: 'https://acme.com/', reason: 'not-found' }));
  });

  it('skips llms.txt links that are not valid URLs', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': { body: html('Acme') },
      'https://acme.com/llms.txt': {
        body: '# Acme\n- [Broken](https://?)\n- [Docs](https://docs.acme.com/)',
        headers: { 'content-type': 'text/plain' }
      },
      'https://docs.acme.com/': { body: html('Acme Docs') }
    });

    const map = await discoverSources('https://acme.com/', { fetcher, probeLabels: [], wildcardLabel: 'random-x' });

    expect(map.sources.map((source) => source.url)).toContain('https://docs.acme.com/');
  });

  it('records a candidate whose robots.txt refuses us as blocked, not as a time-out', async () => {
    const inner = fakeFetcher({
      'https://acme.com/': { body: html('Acme', `<a href="https://docs.acme.com/">Docs</a>${LONG_TEXT}`) },
      'https://docs.acme.com/': { body: html('Acme Docs') }
    });
    const fetcher: DiscoveryFetcher = {
      get: inner.get,
      robots: async (origin) => {
        if (origin === 'https://docs.acme.com') throw new FetchError('blocked', `${origin}/robots.txt`);

        return inner.robots(origin);
      }
    };

    const map = await discoverSources('https://acme.com/', { fetcher, probeLabels: [], wildcardLabel: 'random-x' });

    expect(map.skipped).toContainEqual(expect.objectContaining({ url: 'https://docs.acme.com/', reason: 'blocked' }));
  });

  it('keeps a guessed source whose sitemap lookup outlasts the probe time limit', async () => {
    const inner = fakeFetcher({
      'https://acme.com/': { body: html('Acme') },
      'https://help.acme.com/': { body: html('Acme Help Center') }
    });
    const fetcher: DiscoveryFetcher = {
      robots: inner.robots,
      get(url, options) {
        if (url.startsWith('https://help.acme.com/') && url !== 'https://help.acme.com/') {
          return new Promise<FetchResponse>(() => undefined);
        }

        return inner.get(url, options);
      }
    };

    const map = await discoverSources('acme.com', {
      fetcher,
      probeLabels: ['help'],
      wildcardLabel: 'random-x',
      probeTimeoutMs: 50,
      deadlineMs: 300
    });

    expect(map.sources).toContainEqual(
      expect.objectContaining({ url: 'https://help.acme.com/', llmsTxtUrl: null, sitemapUrls: [] })
    );
  });

  it('records every hop when the last client redirect lands on an HTTP redirect', async () => {
    const refresh = (to: string) => ({ body: `<meta http-equiv="refresh" content="0; url=${to}" />` });
    const fetcher = fakeFetcher({
      'https://acme.com/': refresh('https://acme.com/a'),
      'https://acme.com/a': refresh('https://acme.com/b'),
      'https://acme.com/b': refresh('https://acme.com/c'),
      'https://acme.com/c': { redirectTo: 'https://acme.com/d' },
      'https://acme.com/d': { body: html('Acme') }
    });

    const map = await discoverSources('https://acme.com/', { fetcher, probeLabels: [], wildcardLabel: 'random-x' });

    expect(map.sources[0].redirectChain).toEqual([
      'https://acme.com/',
      'https://acme.com/a',
      'https://acme.com/b',
      'https://acme.com/c',
      'https://acme.com/d'
    ]);
  });
});

function signalsPage(url: string, body: string, status = 200): FetchResponse {
  return { url, status, headers: { 'content-type': 'text/html' }, body, redirects: [], truncated: false };
}

describe('page signals', () => {
  it('follows a meta refresh written with spaces around its attributes', () => {
    const stub = signalsPage('https://acme.com/', '<meta http-equiv = "refresh" content = "0; url=/portal">');

    expect(clientRedirectTarget(stub)).toBe('https://acme.com/portal');
  });

  it('reads documentation about authentication as a page, and an auth endpoint as a sign-in page', () => {
    expect(isLoginWall(signalsPage('https://acme.com/docs/auth/overview', '<p>How sign-in works.</p>'))).toBe(false);
    expect(isLoginUrl('https://acme.com/auth')).toBe(true);
    expect(isLoginUrl('https://acme.com/auth/login')).toBe(true);
    expect(isLoginUrl('https://acme.com/user/sign-in')).toBe(true);
  });
});

describe('discovery evidence and entry points', () => {
  const options = { probeLabels: [] as string[], wildcardLabel: 'random-x' };

  it('takes a short brand name only as a whole word or with its domain', () => {
    expect(identifiesAsBrand(html('HP Help Center'), 'hp.com')).toBe(true);
    expect(identifiesAsBrand(html('hp.com support'), 'hp.com')).toBe(true);
    expect(identifiesAsBrand(html('PHP Help Center'), 'hp.com')).toBe(false);
    expect(identifiesAsBrand(html('PHP.com Support'), 'hp.com')).toBe(false);
    expect(identifiesAsBrand('<meta content="Acme Docs" name="application-name"><title>Help</title>', 'acme.com')).toBe(
      true
    );
  });

  it('keeps short brand substrings in a foreign hostname from widening the scope', () => {
    expect(hostCarriesBrand('php-docs.example', 'hp.com')).toBe(false);
    expect(hostCarriesBrand('hp-docs.example', 'hp.com')).toBe(true);
    expect(hostCarriesBrand('help.acme.com', 'acme.com')).toBe(true);
    expect(urlNamesBrand('https://vendor.example/manual?ref=acme.com', 'acme.com')).toBe(false);
    expect(urlNamesBrand('https://acme.com/docs?ref=vendor.example', 'acme.com')).toBe(true);
  });

  it('keeps a documentation label when the same link also appears under a generic one', () => {
    const signals = readHomepage(
      '<a href="https://acme.example/">Visit</a><a href="https://acme.example/">Documentation</a>',
      'https://acme.com/'
    );

    expect(signals.links).toEqual([{ url: 'https://acme.example/', text: 'Documentation' }]);
  });

  it('follows a script redirect, but not one shown as a code example', () => {
    const example = page('<pre><code>window.location = "https://docs.acme.com/new"</code></pre>');
    const script = page('<script>window.location = "https://docs.acme.com/new"</script>');
    const data = page('<script type="application/json">{"x":"location = \'https://docs.acme.com/new\'"}</script>');
    const quoted = page(`<script>const note = "Example (location = 'https://docs.acme.com/new')";</script>`);

    expect(clientRedirectTarget(example)).toBeNull();
    expect(clientRedirectTarget(data)).toBeNull();
    expect(clientRedirectTarget(quoted)).toBeNull();
    expect(clientRedirectTarget(script)).toBe('https://docs.acme.com/new');
  });

  it('does not follow the links of a guessed source nothing confirms', async () => {
    const { fetcher, requested } = recording(
      fakeFetcher({
        'https://acme.com/': { body: html('Acme') },
        'https://kb.acme.com/': {
          body: html('Knowledge', `<a href="https://developers.acme.com/">Developers</a>${LONG_TEXT}`)
        },
        'https://developers.acme.com/': { body: html('Acme developers') }
      })
    );

    const map = await discoverSources('https://acme.com/', { ...options, fetcher, probeLabels: ['kb'] });

    expect(map.needsConfirmation.map((source) => source.url)).toEqual(['https://kb.acme.com/']);
    expect(map.sources.map((source) => source.url)).toEqual(['https://acme.com/']);
    expect(requested).not.toContain('https://developers.acme.com/');
  });

  it('tries the next link to a source when the first one is broken', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': {
        body: html(
          'Acme',
          `<a href="https://docs.acme.com/getting-started">Docs</a><a href="https://docs.acme.com/guide">Guides</a>`
        )
      },
      'https://docs.acme.com/getting-started': { status: 404, body: html('Not found') },
      'https://docs.acme.com/guide': { body: html('Acme Docs') }
    });

    const map = await discoverSources('https://acme.com/', { ...options, fetcher });

    expect(map.sources.map((source) => [source.url, source.foundAt])).toContainEqual([
      'https://docs.acme.com/',
      'https://docs.acme.com/guide'
    ]);
  });

  it('confirms a guessed source when a confirmed source links to that exact address', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': { body: html('Acme', `<a href="https://docs.acme.com/">Docs</a>${LONG_TEXT}`) },
      'https://docs.acme.com/': { body: html('Acme Docs', `<a href="https://help.acme.com/">Help</a>${LONG_TEXT}`) },
      'https://help.acme.com/': { body: html('Help Center') }
    });

    const map = await discoverSources('https://acme.com/', { ...options, fetcher, probeLabels: ['help'] });

    expect(map.sources.map((source) => [source.url, source.evidence])).toContainEqual([
      'https://help.acme.com/',
      'linked-from-site'
    ]);
    expect(map.needsConfirmation).toEqual([]);
  });

  it('keeps two directories of one unbranded host as two sources', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': {
        body: html(
          'Acme',
          `<a href="https://pages.example/tenant/help/start">Help</a>` +
            `<a href="https://pages.example/tenant/docs/start">Docs</a>`
        )
      },
      'https://pages.example/tenant/help/start': { body: html('Acme help', `${LONG_TEXT} Acme`) },
      'https://pages.example/tenant/docs/start': { body: html('Acme docs', `${LONG_TEXT} Acme`) }
    });

    const map = await discoverSources('https://acme.com/', { ...options, fetcher });

    expect(map.sources.map((source) => source.url)).toEqual([
      'https://acme.com/',
      'https://pages.example/tenant/help/',
      'https://pages.example/tenant/docs/'
    ]);
  });

  it('skips a guessed subdomain that redirects to a vendor sign-in page with nothing of the brand', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': { body: html('Acme') },
      'https://support.acme.com/': { redirectTo: 'https://login.vendor.example/signin' },
      'https://login.vendor.example/signin': {
        body: '<html><head><title>Sign in</title></head><body><input type="password"></body></html>'
      }
    });

    const map = await discoverSources('https://acme.com/', { ...options, fetcher, probeLabels: ['support'] });

    expect([...map.sources, ...map.needsConfirmation].map((source) => source.url)).toEqual(['https://acme.com/']);
    expect(map.skipped).toContainEqual(expect.objectContaining({ reason: 'off-brand' }));
  });

  it('skips an allowed path that redirects to another host, which the reader could not read', async () => {
    const fetcher = fakeFetcher(
      {
        'https://acme.com/': { body: html('Acme', `<a href="https://support.acme.com/">Support</a>${LONG_TEXT}`) },
        'https://support.acme.com/': {
          body: '<html><head><title>Acme service desk</title></head><body><input type="password"></body></html>'
        },
        'https://support.acme.com/wiki/': { redirectTo: 'https://wiki.acme.com/home' },
        'https://wiki.acme.com/home': { body: html('Acme wiki', `${LONG_TEXT} Acme`) }
      },
      { 'https://support.acme.com': { allowPaths: ['/wiki/'] } }
    );

    const map = await discoverSources('https://acme.com/', { ...options, fetcher });

    expect(map.sources.map((source) => source.url)).not.toContain('https://support.acme.com/wiki/');
    expect(map.skipped).toContainEqual(expect.objectContaining({ reason: 'redirected-off-host' }));
  });

  it('keeps a docs host whose page has the same path, title and size as the wildcard answer', async () => {
    const filler = (word: string) => `<p>${word.repeat(300)}</p>`;
    const fetcher = fakeFetcher({
      'https://acme.com/': { body: html('Acme') },
      'https://random-x.acme.com/': { body: html('Acme', filler('a')) },
      'https://docs.acme.com/': { body: html('Acme', filler('b')) }
    });

    const map = await discoverSources('https://acme.com/', { ...options, fetcher, probeLabels: ['docs'] });

    expect(map.skipped).not.toContainEqual(expect.objectContaining({ reason: 'wildcard-dns' }));
    expect(map.sources.map((source) => source.url)).toContain('https://docs.acme.com/');
  });

  it('still spots a wildcard answer that echoes the host it was asked for', async () => {
    const echo = (label: string) => ({
      body: html('Acme', `<p>${label}.acme.com is not set up yet. ${LONG_TEXT}</p>`)
    });
    const fetcher = fakeFetcher({
      'https://acme.com/': { body: html('Acme') },
      'https://random-x.acme.com/': echo('random-x'),
      'https://docs.acme.com/': echo('docs')
    });

    const map = await discoverSources('https://acme.com/', { ...options, fetcher, probeLabels: ['docs'] });

    expect(map.skipped).toContainEqual(expect.objectContaining({ reason: 'wildcard-dns' }));
  });

  it('takes a sitemap robots.txt declares on another host', async () => {
    const fetcher = fakeFetcher(
      { 'https://acme.com/': { body: html('Acme') } },
      { 'https://acme.com': { sitemaps: ['https://cdn.example/acme/sitemap.xml', 'ftp://cdn.example/x.xml'] } }
    );

    const map = await discoverSources('https://acme.com/', { ...options, fetcher });

    expect(map.sources[0].sitemapUrls).toEqual(['https://cdn.example/acme/sitemap.xml']);
  });

  it('ends the requests of a guessed subdomain when its time limit passes', async () => {
    const inner = fakeFetcher({ 'https://acme.com/': { body: html('Acme') } });
    let probeAborted = false;
    const fetcher: DiscoveryFetcher = {
      robots: inner.robots,
      get(url, requestOptions) {
        if (!url.startsWith('https://docs.acme.com')) return inner.get(url, requestOptions);

        return new Promise<FetchResponse>((_, reject) => {
          requestOptions?.signal?.addEventListener('abort', () => {
            probeAborted = true;
            reject(requestOptions.signal?.reason);
          });
        });
      }
    };

    await discoverSources('acme.com', { fetcher, probeLabels: ['docs'], probeTimeoutMs: 50, deadlineMs: 5_000 });

    expect(probeAborted).toBe(true);
  });

  it('follows a confirmed source to the next one while its own sitemap lookup still hangs', async () => {
    const inner = fakeFetcher({
      'https://acme.com/': { body: html('Acme', `<a href="https://docs.acme.com/">Docs</a>${LONG_TEXT}`) },
      'https://docs.acme.com/': { body: html('Acme Docs', `<a href="https://help.acme.com/">Help</a>${LONG_TEXT}`) },
      'https://help.acme.com/': { body: html('Acme Help') }
    });
    const fetcher: DiscoveryFetcher = {
      robots: inner.robots,
      get(url, requestOptions) {
        if (url.startsWith('https://docs.acme.com/') && url !== 'https://docs.acme.com/') {
          return new Promise<FetchResponse>((_, reject) =>
            requestOptions?.signal?.addEventListener('abort', () => reject(requestOptions.signal?.reason))
          );
        }

        return inner.get(url, requestOptions);
      }
    };

    const map = await discoverSources('https://acme.com/', { ...options, fetcher, deadlineMs: 300 });

    expect(map.sources.map((source) => source.url)).toEqual([
      'https://acme.com/',
      'https://docs.acme.com/',
      'https://help.acme.com/'
    ]);
  });
});

describe('discovery third review', () => {
  const options = { probeLabels: [] as string[], wildcardLabel: 'random-x' };

  it('accepts a second-hop source while an unrelated first-pass candidate hangs', async () => {
    const inner = fakeFetcher({
      'https://acme.com/': {
        body: html(
          'Acme',
          `<a href="https://docs.acme.com/">Docs</a><a href="https://slow.acme-support.example/">Docs</a>${LONG_TEXT}`
        )
      },
      'https://docs.acme.com/': { body: html('Acme Docs', `<a href="https://help.acme.com/">Help</a>${LONG_TEXT}`) },
      'https://help.acme.com/': { body: html('Acme Help') }
    });
    const fetcher: DiscoveryFetcher = {
      robots: inner.robots,
      get(url, requestOptions) {
        if (url === 'https://slow.acme-support.example/') {
          return new Promise<FetchResponse>((_, reject) =>
            requestOptions?.signal?.addEventListener('abort', () => reject(requestOptions.signal?.reason))
          );
        }

        return inner.get(url, requestOptions);
      }
    };

    const map = await discoverSources('https://acme.com/', { ...options, fetcher, deadlineMs: 400 });

    expect(map.sources.map((source) => source.url)).toContain('https://help.acme.com/');
  });

  it('tries another hub link when the first entry point to its source fails', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': { body: html('Acme', `<a href="/support">Support</a>${LONG_TEXT}`) },
      'https://acme.com/support': {
        body: html(
          'Support',
          `<a href="https://docs.acme.com/old">Docs</a><a href="https://docs.acme.com/guide">Guide</a>${LONG_TEXT}`
        )
      },
      'https://docs.acme.com/old': { status: 404, body: html('Not found') },
      'https://docs.acme.com/guide': { body: html('Acme Docs') }
    });

    const map = await discoverSources('https://acme.com/', { ...options, fetcher });

    expect(map.sources.map((source) => [source.url, source.foundAt])).toContainEqual([
      'https://docs.acme.com/',
      'https://docs.acme.com/guide'
    ]);
  });

  it('keeps entry points that land on different reading roots as two sources', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': {
        body: html(
          'Acme',
          `<a href="https://docs.acme.com/start">Start</a><a href="https://docs.acme.com/guide">Guide</a>${LONG_TEXT}`
        )
      },
      'https://docs.acme.com/start': { redirectTo: 'https://v2.docs.acme.com/' },
      'https://v2.docs.acme.com/': { body: html('Acme v2 Docs') },
      'https://docs.acme.com/guide': { body: html('Acme Docs') }
    });

    const map = await discoverSources('https://acme.com/', { ...options, fetcher });

    expect(map.sources.map((source) => source.url)).toEqual([
      'https://acme.com/',
      'https://v2.docs.acme.com/',
      'https://docs.acme.com/'
    ]);
  });

  it('treats identical catch-all pages as the same answer without masking', async () => {
    const shell = { body: html('Acme Docs') };
    const fetcher = fakeFetcher({
      'https://acme.com/': { body: html('Acme') },
      'https://docs.acme.com/': shell,
      'https://random-x.acme.com/': shell
    });

    const map = await discoverSources('https://acme.com/', { ...options, fetcher, probeLabels: ['docs'] });

    expect(map.sources.map((source) => source.url)).toEqual(['https://acme.com/']);
    expect(map.skipped.map((entry) => entry.reason)).toEqual(['wildcard-dns']);
  });

  it('does not take a referral parameter for brand evidence', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': {
        body: html('Acme', `<a href="https://vendor.example/manual?ref=acme.com">Manual</a>${LONG_TEXT}`)
      },
      'https://vendor.example/manual?ref=acme.com': { body: html('Vendor manual') }
    });

    const map = await discoverSources('https://acme.com/', { ...options, fetcher });

    expect(map.sources.map((source) => source.url)).toEqual(['https://acme.com/']);
    expect(map.skipped).toContainEqual(expect.objectContaining({ reason: 'off-brand' }));
  });

  it('reads a foreign host with a short brand substring only within the linked directory', async () => {
    const fetcher = fakeFetcher({
      'https://hp.com/': {
        body: html('HP', `<a href="https://php-docs.example/hp/start">Docs</a>${LONG_TEXT}`)
      },
      'https://php-docs.example/hp/start': { body: html('HP docs', 'hp.com setup guide. '.repeat(40)) }
    });

    const map = await discoverSources('https://hp.com/', { ...options, fetcher });

    expect(map.sources.map((source) => [source.url, source.evidence])).toContainEqual([
      'https://php-docs.example/hp/',
      'linked-from-site'
    ]);
  });

  it('does not confirm links taken from a hub that landed on another host', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/': { body: html('Acme', `<a href="/support">Support</a>${LONG_TEXT}`) },
      'https://acme.com/support': { redirectTo: 'https://portal.vendor.example/' },
      'https://portal.vendor.example/': {
        body: html('Vendor portal', `<a href="https://docs.vendor.example/">Documentation</a>${LONG_TEXT}`)
      },
      'https://docs.vendor.example/': {
        body: html('Vendor docs', 'A guide to Vendor products for Acme teams. '.repeat(20))
      }
    });

    const map = await discoverSources('https://acme.com/', { ...options, fetcher });

    expect(map.sources.map((source) => source.url)).toEqual(['https://acme.com/']);
    expect(map.needsConfirmation.map((source) => source.url)).toEqual(['https://docs.vendor.example/']);
  });

  it('reads one hub page per group before spending the rest of the hub budget', async () => {
    const docsLinks = Array.from({ length: 8 }, (_, index) => `<a href="/docs/${index}">Doc ${index}</a>`).join('');
    const fetcher = fakeFetcher({
      'https://acme.com/': { body: html('Acme', `${docsLinks}<a href="/support">Support</a>${LONG_TEXT}`) },
      'https://acme.com/support': {
        body: html('Support', `<a href="https://ext.example/docs">Documentation</a>${LONG_TEXT}`)
      },
      'https://ext.example/docs': { body: html('External docs', 'External documentation for Acme. '.repeat(20)) }
    });

    const map = await discoverSources('https://acme.com/', { ...options, fetcher });

    expect(map.sources.map((source) => source.url)).toContain('https://ext.example/');
  });

  it('emits the landing as the root when an allowed path redirects away on its host', async () => {
    const fetcher = fakeFetcher(
      {
        'https://acme.com/': {
          body: html('Acme', `<a href="https://login.acme.com/support">Support</a>${LONG_TEXT}`)
        },
        'https://login.acme.com/support': { body: '<html><body><input type="password">Sign in</body></html>' },
        'https://login.acme.com/wiki/': { redirectTo: 'https://login.acme.com/help/' },
        'https://login.acme.com/help/': { body: html('Acme help', LONG_TEXT) }
      },
      { 'https://login.acme.com': { allowPaths: ['/wiki/'] } }
    );

    const map = await discoverSources('https://acme.com/', { ...options, fetcher });

    expect(map.sources).toContainEqual(
      expect.objectContaining({
        url: 'https://login.acme.com/help/',
        foundVia: 'robots-allow',
        access: 'open'
      })
    );
  });

  it('skips an allowed path that lands back on sign-in', async () => {
    const fetcher = fakeFetcher(
      {
        'https://acme.com/': {
          body: html('Acme', `<a href="https://login.acme.com/support">Support</a>${LONG_TEXT}`)
        },
        'https://login.acme.com/support': { body: '<html><body><input type="password">Sign in</body></html>' },
        'https://login.acme.com/wiki/': { redirectTo: 'https://login.acme.com/sign-in' },
        'https://login.acme.com/sign-in': { body: '<html><body><input type="password">Sign in</body></html>' }
      },
      { 'https://login.acme.com': { allowPaths: ['/wiki/'] } }
    );

    const map = await discoverSources('https://acme.com/', { ...options, fetcher });

    expect(map.skipped).toContainEqual(expect.objectContaining({ reason: 'login-required' }));
  });

  it('looks for llms.txt under a scoped product input', async () => {
    const fetcher = fakeFetcher({
      'https://acme.com/product/': { body: html('Acme product') },
      'https://acme.com/product/llms.txt': {
        body: '# Acme\n- [Platform](https://acme.com/product/platform)',
        headers: { 'content-type': 'text/plain' }
      }
    });

    const map = await discoverSources('https://acme.com/product/', { ...options, fetcher });

    expect(map.sources[0].llmsTxtUrl).toBe('https://acme.com/product/llms.txt');
  });
});

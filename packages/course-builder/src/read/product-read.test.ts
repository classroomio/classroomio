import { describe, expect, it } from 'vitest';

import type { DiscoveredSource, DiscoveryFetcher } from '../discover/discover';
import { ALLOW_ALL_ROBOTS } from '../fetch/robots';
import type { FetchResponse } from '../fetch/types';
import type { PageRenderer } from './types';
import { readSource, type ReadSourceOptions } from './read-source';

interface Route {
  body?: string;
  contentType?: string;
  bytes?: Buffer;
}

const FILLER = 'Every step is explained so that a new administrator can follow along without help. '.repeat(4);

function article(title: string, links: string[] = [], head = '', extra = ''): string {
  const anchors = links.map((href) => `<a href="${href}">${href.split('/').pop() || 'home'}</a>`).join(' ');

  return `<html lang="en"><head><title>${title} | Acme</title>${head}</head><body><main><h1>${title}</h1><p>${title} in Acme: ${FILLER}</p>${extra}<p>${anchors}</p></main></body></html>`;
}

function fixture(routes: Record<string, Route>): DiscoveryFetcher & { requested: string[] } {
  const requested: string[] = [];

  return {
    requested,
    async get(url, options): Promise<FetchResponse> {
      requested.push(url);
      const route = routes[url];
      if (!route) {
        return {
          url,
          status: 404,
          headers: { 'content-type': 'text/html' },
          body: 'Not found',
          redirects: [],
          truncated: false
        };
      }

      return {
        url,
        status: 200,
        headers: { 'content-type': route.contentType ?? 'text/html' },
        body: options?.binary ? '' : (route.body ?? ''),
        ...(options?.binary && route.bytes ? { bytes: route.bytes } : {}),
        redirects: [],
        truncated: false
      };
    },
    async robots() {
      return ALLOW_ALL_ROBOTS;
    }
  };
}

function productSource(): DiscoveredSource {
  return {
    kind: 'product-site',
    url: 'https://acme.com/',
    title: 'Acme',
    foundVia: 'input',
    foundAt: 'https://acme.com/',
    redirectChain: ['https://acme.com/'],
    ownership: 'own',
    evidence: 'input',
    access: 'open',
    llmsTxtUrl: null,
    sitemapUrls: []
  };
}

function options(fetcher: DiscoveryFetcher, extra: Partial<ReadSourceOptions> = {}): ReadSourceOptions {
  return {
    fetcher,
    source: productSource(),
    brandDomain: 'acme.com',
    preferredLocale: 'en',
    maxPages: 50,
    ...extra
  };
}

const read = (result: Awaited<ReturnType<typeof readSource>>) => result.tree.pages.map((entry) => entry.url);

describe('reading a product site', () => {
  it('reads the reference pages once each, then what the product does and its questions, before articles', async () => {
    const fetcher = fixture({
      'https://acme.com/': {
        body: article('Home', [
          'https://acme.com/blog/weather',
          'https://acme.com/features/alerts',
          'https://acme.com/faq',
          'https://acme.com/pricing',
          'https://acme.com/about',
          'https://acme.com/contact'
        ])
      },
      'https://acme.com/pricing': { body: article('Pricing') },
      'https://acme.com/about': { body: article('About Acme') },
      'https://acme.com/contact': { body: article('Contact') },
      'https://acme.com/blog/weather': { body: article('Weather') },
      'https://acme.com/features/alerts': { body: article('Alerts') },
      'https://acme.com/faq': { body: article('Questions') }
    });

    const result = await readSource(options(fetcher, { maxPages: 6 }));

    expect(read(result).sort()).toEqual([
      'https://acme.com/',
      'https://acme.com/about',
      'https://acme.com/contact',
      'https://acme.com/faq',
      'https://acme.com/features/alerts',
      'https://acme.com/pricing'
    ]);
  });

  it('leaves out news articles, keeps explainers wherever they sit, and reads one pricing page', async () => {
    const fetcher = fixture({
      'https://acme.com/': {
        body: article('Home', [
          'https://acme.com/launch-news',
          'https://acme.com/how-to-calibrate',
          'https://acme.com/pricing',
          'https://acme.com/plans'
        ])
      },
      'https://acme.com/launch-news': {
        body: article('Acme announces a new office', [], '<meta property="og:type" content="article">')
      },
      'https://acme.com/how-to-calibrate': {
        body: article('How to calibrate a meter', [], '<meta property="og:type" content="article">')
      },
      'https://acme.com/pricing': { body: article('Pricing') },
      'https://acme.com/plans': { body: article('Plans') }
    });

    const result = await readSource(options(fetcher));

    expect(read(result)).toContain('https://acme.com/how-to-calibrate');
    expect(read(result)).not.toContain('https://acme.com/launch-news');
    expect(result.inventory.find((entry) => entry.url.endsWith('launch-news'))).toMatchObject({
      status: 'out-of-scope',
      detail: 'news'
    });
    expect(read(result).filter((url) => /pricing|plans/.test(url))).toHaveLength(1);
  });

  it('reserves the pricing page by its URL, so a link labelled Pricing never stands in for it', async () => {
    const home = article(
      'Home',
      [],
      '',
      '<a href="https://acme.com/pricing">Pricing</a> <a href="https://acme.com/calculator">Pricing</a>'
    );
    const fetcher = fixture({
      'https://acme.com/': { body: home },
      'https://acme.com/calculator': { body: article('Savings calculator') },
      'https://acme.com/pricing': { body: article('Pricing') }
    });

    const result = await readSource(options(fetcher));

    expect(read(result)).toContain('https://acme.com/pricing');
    expect(read(result)).toContain('https://acme.com/calculator');
  });

  it('reads the pricing page in the language the site is read in, even after one in another language', async () => {
    const frenchPage = (title: string, links: string[] = []) => article(title, links).replace('lang="en"', 'lang="fr"');
    const features = Array.from({ length: 10 }, (_, index) => `https://acme.com/fr/fonctionnalites/f${index}`);
    const fetcher = fixture({
      'https://acme.com/': {
        body: frenchPage('Accueil', ['https://acme.com/pricing', 'https://acme.com/fr/tarifs', ...features])
      },
      'https://acme.com/pricing': { body: article('Pricing') },
      'https://acme.com/fr/tarifs': { body: frenchPage('Tarifs') },
      ...Object.fromEntries(features.map((url, index) => [url, { body: frenchPage(`Fonction ${index}`) }]))
    });

    const result = await readSource(options(fetcher));

    expect(read(result)).toContain('https://acme.com/fr/tarifs');
    expect(read(result)).not.toContain('https://acme.com/pricing');
  });

  it('reads sitemap-listed pages under the useful paths first, not only pages the home page links to', async () => {
    const urls = ['https://acme.com/misc-a', 'https://acme.com/misc-b', 'https://acme.com/solutions/clinics'];
    const sitemap = `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls
      .map((url) => `<url><loc>${url}</loc></url>`)
      .join('')}</urlset>`;
    const fetcher = fixture({
      'https://acme.com/': { body: article('Home') },
      'https://acme.com/sitemap.xml': { body: sitemap, contentType: 'application/xml' },
      ...Object.fromEntries(urls.map((url) => [url, { body: article(url.split('/').pop()!) }]))
    });

    const result = await readSource({
      ...options(fetcher, { maxPages: 2 }),
      source: { ...productSource(), sitemapUrls: ['https://acme.com/sitemap.xml'] }
    });

    expect(read(result).sort()).toEqual(['https://acme.com/', 'https://acme.com/solutions/clinics']);
  });

  it('leaves the paths of a documentation source on the same host to that source', async () => {
    const fetcher = fixture({
      'https://acme.com/': { body: article('Home', ['https://acme.com/docs/setup', 'https://acme.com/features/a']) },
      'https://acme.com/docs/setup': { body: article('Setup') },
      'https://acme.com/features/a': { body: article('Alerts') }
    });

    const result = await readSource(options(fetcher, { siblingRoots: ['https://acme.com/docs'] }));

    expect(read(result)).toContain('https://acme.com/features/a');
    expect(fetcher.requested).not.toContain('https://acme.com/docs/setup');
  });
});

describe('reading files and videos linked from pages', () => {
  const manual = [
    'USER MANUAL',
    '',
    '1 Installation',
    'Switch the meter on and hold the button until the display shows a steady light, then wait for the unit to finish its self check before you connect any cable. '.repeat(
      10
    )
  ].join('\n');
  const pdf = { bytes: Buffer.from('%PDF-1.4 fixture'), contentType: 'application/pdf' };

  it('reads a PDF from the site as a document page, and only up to ten of them', async () => {
    const files = Array.from({ length: 12 }, (_, index) => `https://acme.com/files/manual-${index}.pdf`);
    const fetcher = fixture({
      'https://acme.com/': { body: article('Home', [...files, 'https://other.com/outside.pdf']) },
      ...Object.fromEntries(files.map((url) => [url, pdf])),
      'https://other.com/outside.pdf': pdf
    });

    const result = await readSource(options(fetcher, { extractPdf: async () => manual }));

    const documents = result.tree.pages.filter((entry) => entry.url.endsWith('.pdf'));
    expect(documents).toHaveLength(10);
    expect(documents[0].content?.text).toContain('## Installation');
    expect(result.representations.document).toBe(10);
    expect(fetcher.requested).not.toContain('https://other.com/outside.pdf');
  });

  it('does not read PDFs when the host gives no way to extract them, or when a file is not a PDF', async () => {
    const routes = {
      'https://acme.com/': { body: article('Home', ['https://acme.com/files/a.pdf']) },
      'https://acme.com/files/a.pdf': { bytes: Buffer.from('<html>login</html>'), contentType: 'application/pdf' }
    };

    const withoutExtractor = await readSource(options(fixture(routes)));
    const notAPdf = await readSource(options(fixture(routes), { extractPdf: async () => manual }));

    expect(read(withoutExtractor)).toEqual(['https://acme.com/']);
    expect(read(notAPdf)).toEqual(['https://acme.com/']);
    expect(notAPdf.inventory.find((entry) => entry.url.endsWith('a.pdf'))?.status).toBe('failed');
  });

  it('turns the captions of an embedded video into a cited source page, and only when a provider is given', async () => {
    const embed = '<iframe src="https://www.youtube.com/embed/abcdefghijk" title="Demo"></iframe>';
    const routes = { 'https://acme.com/': { body: article('Home', [], '', embed) } };
    const captionsFor = async ({ title }: { url: string; title: string | null }) => ({
      url: 'https://www.youtube.com/watch?v=abcdefghijk',
      title,
      text: Array.from({ length: 12 }, (_, index) => `The presenter explains step ${index} of the setup.`).join(' '),
      language: 'en'
    });

    const withCaptions = await readSource(options(fixture(routes), { captionsFor }));
    const without = await readSource(options(fixture(routes)));

    const video = withCaptions.tree.pages.find((entry) => entry.url.includes('youtube.com/watch'));
    expect(video?.title).toBe('Demo');
    expect(video?.content?.text).toContain('step 11 of the setup');
    expect(withCaptions.representations.captions).toBe(1);
    expect(without.tree.pages.some((entry) => entry.url.includes('youtube.com'))).toBe(false);
  });

  it('renders the pages that need a browser after the pages that do not', async () => {
    const shell =
      '<html><head><title>App</title><script src="/app.js"></script></head><body><div id="app"></div></body></html>';
    const fetcher = fixture({
      'https://acme.com/': {
        body: article('Home', [
          'https://acme.com/features/live',
          'https://acme.com/features/alerts',
          'https://acme.com/faq'
        ])
      },
      'https://acme.com/features/live': { body: shell },
      'https://acme.com/features/alerts': { body: article('Alerts') },
      'https://acme.com/faq': { body: article('Questions') }
    });
    const rendered: string[] = [];
    const renderer: PageRenderer = {
      async render(url) {
        rendered.push(url);

        return { finalUrl: url, status: 200, html: article('Live view'), observedJson: [] };
      }
    };
    const order: string[] = [];

    await readSource(options(fetcher, { renderer, onPage: (page) => order.push(page.url) }));

    expect(rendered).toEqual(['https://acme.com/features/live']);
    expect(order[order.length - 1]).toBe('https://acme.com/features/live');
    expect(order).toContain('https://acme.com/features/alerts');
    expect(order).toContain('https://acme.com/faq');
    expect(fetcher.requested.filter((url) => url === 'https://acme.com/features/live')).toHaveLength(1);
  });

  it('stops putting shells off once renders keep failing, and says how many pages it read without rendering', async () => {
    const shell = (links: string[] = []) =>
      `<html><head><title>App</title><script src="/app.js"></script></head><body><div id="app">${links
        .map((href) => `<a href="${href}">more</a>`)
        .join('')}</div></body></html>`;
    const fetcher = fixture({
      'https://acme.com/': {
        body: article('Home', [
          'https://acme.com/features/a',
          'https://acme.com/features/b',
          'https://acme.com/features/c'
        ])
      },
      'https://acme.com/features/a': { body: shell() },
      'https://acme.com/features/b': { body: shell() },
      'https://acme.com/features/c': { body: shell(['https://acme.com/misc-d', 'https://acme.com/misc-e']) },
      'https://acme.com/misc-d': { body: shell() },
      'https://acme.com/misc-e': { body: shell() }
    });
    const renderer: PageRenderer = {
      async render(_url, renderOptions) {
        renderOptions.onStart?.();
        throw new Error('render timed out');
      }
    };

    const result = await readSource(options(fetcher, { renderer }));

    expect(fetcher.requested.filter((url) => url === 'https://acme.com/misc-d')).toHaveLength(1);
    expect(result.tree.notes).toContain('2 pages were read without rendering: renders kept failing');
  });
});

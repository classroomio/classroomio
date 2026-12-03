import { describe, expect, it } from 'vitest';
import type { SourcePage } from '../sources/types';
import {
  buildCorpus,
  corpusLocale,
  MAX_PAGE_CHARS,
  MIN_MEDIA_PAGE_WORDS,
  MIN_PAGE_WORDS,
  teachablePages,
  titleKey
} from './corpus';
import { EXCLUDED_PATH_SEGMENTS, exclusionFor, pathSegmentGlobs } from './exclude';

const LONG_TEXT =
  'A dashboard groups the numbers your team watches, so everyone reads the same figures instead of rebuilding them.';

function page(overrides: Partial<SourcePage> & { id: string; title: string }): SourcePage {
  const { id, title, ...rest } = overrides;

  return {
    id,
    title,
    url: rest.url ?? `https://acme.com/docs/${id}`,
    kind: 'page',
    summary: null,
    labels: [],
    parentId: null,
    position: null,
    order: 0,
    depth: 0,
    path: [],
    updatedAt: null,
    locale: 'en',
    content: {
      format: 'html',
      text: `<main><h1>${title}</h1><p>${LONG_TEXT} ${LONG_TEXT} ${LONG_TEXT} ${LONG_TEXT}</p></main>`
    },
    ...rest
  };
}

function withOrder(pages: SourcePage[]): SourcePage[] {
  return pages.map((entry, index) => ({ ...entry, order: index }));
}

describe('corpus', () => {
  it('builds ordered blocks with stable ids and a word count per page', () => {
    const corpus = buildCorpus(withOrder([page({ id: 'dashboards', title: 'Dashboards' })]), 'en');
    const [dashboard] = corpus.pages;

    expect(dashboard.blocks.map((block) => block.kind)).toEqual(['heading', 'paragraph']);
    expect(dashboard.blocks[0].id).toMatch(/^[0-9a-f]{8}-0-[0-9a-f]{8}$/);
    expect(dashboard.contentHash).toMatch(/^[0-9a-f]{16}$/);
    expect(dashboard.wordCount).toBeGreaterThan(20);
    expect(dashboard.excluded).toBeNull();
  });

  it('cuts a page at the size limit, and keeps nothing of a page that is one block over it', () => {
    const entries = Array.from({ length: 1200 }, (_, index) => `<p>Entry ${index}. ${LONG_TEXT}</p>`).join('');
    const corpus = buildCorpus(
      withOrder([
        page({ id: 'reference', title: 'Reference', content: { format: 'html', text: `<main>${entries}</main>` } }),
        page({
          id: 'specification',
          title: 'Specification',
          content: { format: 'html', text: `<main><p>${'schema '.repeat(MAX_PAGE_CHARS / 5)}</p></main>` }
        })
      ]),
      'en'
    );
    const [reference, specification] = corpus.pages;
    const kept = reference.blocks.reduce((total, block) => total + block.text.length, 0);
    const next = `Entry ${reference.blocks.length}. ${LONG_TEXT}`;

    expect(reference.blocks.map((block) => block.text.split('.')[0])).toEqual(
      reference.blocks.map((_, index) => `Entry ${index}`)
    );
    expect(kept).toBeLessThanOrEqual(MAX_PAGE_CHARS);
    expect(kept + next.length).toBeGreaterThan(MAX_PAGE_CHARS);
    expect(reference.excluded).toBeNull();
    expect(specification.blocks).toEqual([]);
    expect(specification.excluded).toBe('too-short');
  });

  it('keeps a block id while its text is unchanged and changes it when the text changes', () => {
    const before = buildCorpus(withOrder([page({ id: 'dashboards', title: 'Dashboards' })]), 'en').pages[0];
    const same = buildCorpus(withOrder([page({ id: 'dashboards', title: 'Dashboards' })]), 'en').pages[0];
    const edited = buildCorpus(
      withOrder([
        page({
          id: 'dashboards',
          title: 'Dashboards',
          content: {
            format: 'html',
            text: `<main><h1>Dashboards</h1><p>${LONG_TEXT} ${LONG_TEXT} ${LONG_TEXT} Charts are widgets.</p></main>`
          }
        })
      ]),
      'en'
    ).pages[0];

    expect(same.blocks[0].id).toBe(before.blocks[0].id);
    expect(edited.blocks[1].id).not.toBe(before.blocks[1].id);
  });

  it('ignores a label that most pages of the source show, but keeps one that marks a single page', () => {
    const shared = Array.from({ length: 10 }, (_, index) =>
      page({ id: `page-${index}`, title: `Topic ${index}`, labels: ['legacy'] })
    );
    const lone = page({ id: 'old', title: 'Old topic', labels: ['archived'] });

    const corpus = buildCorpus(withOrder([...shared, lone]), 'en');

    expect(corpus.pages.filter((entry) => entry.excluded === 'obsolete').map((entry) => entry.pageId)).toEqual(['old']);
  });

  it('judges a shared label within each source, so a clean source never lifts another source’s navigation label', () => {
    const legacySource = Array.from({ length: 40 }, (_, index) =>
      page({ id: `a-${index}`, title: `Guide ${index}`, labels: ['Legacy'], url: `https://help.acme.com/a-${index}` })
    );
    const cleanSource = Array.from({ length: 60 }, (_, index) =>
      page({ id: `b-${index}`, title: `Topic ${index}`, url: `https://docs.acme.com/b-${index}` })
    );
    const sourceOf = new Map([
      ...legacySource.map((entry) => [entry.id, 'https://help.acme.com/'] as const),
      ...cleanSource.map((entry) => [entry.id, 'https://docs.acme.com/'] as const)
    ]);

    const corpus = buildCorpus(withOrder([...legacySource, ...cleanSource]), 'en', { sourceOf });

    expect(teachablePages(corpus)).toHaveLength(100);
  });

  it('ignores a label every page of a partly read help centre shows, and keeps a lone obsolete page dropped', () => {
    const partial = Array.from({ length: 3 }, (_, index) =>
      page({ id: `p-${index}`, title: `Guide ${index}`, labels: ['Legacy'], url: `https://help.acme.com/p-${index}` })
    );
    const pair = [
      page({ id: 'live', title: 'Live', url: 'https://kb.acme.com/live' }),
      page({ id: 'gone', title: 'Gone', labels: ['Deprecated'], url: 'https://kb.acme.com/gone' })
    ];

    const corpus = buildCorpus(withOrder([...partial, ...pair]), 'en');

    expect(teachablePages(corpus).map((entry) => entry.pageId)).toEqual(['p-0', 'p-1', 'p-2', 'live']);
    expect(corpus.pages.find((entry) => entry.pageId === 'gone')?.excluded).toBe('obsolete');
  });

  it('builds in the language the pages are in when none is in the preferred one', () => {
    const french = [
      page({ id: 'a', title: 'Notes', locale: 'fr' }),
      page({ id: 'b', title: 'Rapports', locale: 'fr' })
    ];

    const corpus = buildCorpus(withOrder(french), 'en');

    expect(corpus.locale).toBe('fr');
    expect(corpus.pages.some((entry) => entry.excluded === 'other-locale')).toBe(false);
  });

  it('builds in the language holding the documentation, not one stray page in the preferred language', () => {
    const helpCentre = Array.from({ length: 30 }, (_, index) =>
      page({ id: `fr-${index}`, title: `Article ${index}`, locale: 'fr' })
    );
    const productPage = page({ id: 'en', title: 'Product', locale: 'en', url: 'https://acme.com/product' });

    const corpus = buildCorpus(withOrder([...helpCentre, productPage]), 'en', {
      rungs: new Map([['en', 2]])
    });

    expect(corpus.locale).toBe('fr');
    expect(teachablePages(corpus)).toHaveLength(30);
    expect(corpus.pages.find((entry) => entry.pageId === 'en')?.excluded).toBe('other-locale');
  });

  it('keeps the preferred language while it holds a real share of the material', () => {
    const long = (text: string) => ({ format: 'html' as const, text: `<main><p>${text.repeat(40)}</p></main>` });
    const english = page({ id: 'en', title: 'Guide', locale: 'en', content: long(`${LONG_TEXT} `) });
    const french = Array.from({ length: 3 }, (_, index) =>
      page({ id: `fr-${index}`, title: `Article ${index}`, locale: 'fr' })
    );

    expect(
      corpusLocale(
        [
          { locale: 'en', words: 1500, rung: 2 },
          { locale: 'fr', words: 9000, rung: 1 }
        ],
        'en'
      )
    ).toBe('en');
    expect(
      corpusLocale(
        [
          { locale: 'en', words: 300, rung: 1 },
          { locale: 'fr', words: 200, rung: 1 }
        ],
        'en'
      )
    ).toBe('en');
    expect(
      corpusLocale(
        [
          { locale: 'en', words: 900, rung: 2 },
          { locale: 'fr', words: 400, rung: 1 }
        ],
        'en'
      )
    ).toBe('fr');
    expect(buildCorpus(withOrder([english, ...french]), 'en').locale).toBe('en');
  });

  it('excludes obsolete, placeholder, release, legal and community pages with their reason', () => {
    const corpus = buildCorpus(
      withOrder([
        page({ id: 'old', title: 'Data sources [Deprecated]' }),
        page({ id: 'empty', title: 'Test' }),
        page({ id: 'notes', title: 'Release notes 4.2' }),
        page({ id: 'legal', title: 'Privacy policy', url: 'https://acme.com/privacy' }),
        page({ id: 'chat', title: 'Getting started', url: 'https://acme.com/community/getting-started' }),
        page({ id: 'labels', title: 'Exports', labels: ['Archived'] }),
        page({ id: 'good', title: 'Reports' })
      ]),
      'en'
    );

    expect(Object.fromEntries(corpus.pages.map((entry) => [entry.pageId, entry.excluded]))).toEqual({
      old: 'obsolete',
      empty: 'placeholder',
      notes: 'release-notes',
      legal: 'legal-or-company',
      chat: 'community',
      labels: 'obsolete',
      good: null
    });
    expect(corpus.pages.find((entry) => entry.pageId === 'notes')?.referenceOnly).toBe(true);
    expect(corpus.excluded.obsolete).toBe(2);
    expect(teachablePages(corpus).map((entry) => entry.pageId)).toEqual(['good']);
  });

  it('recognises release pages by a version-number title or a releases section, not by the verb', () => {
    const corpus = buildCorpus(
      withOrder([
        page({ id: 'r1', title: 'Release 7.3' }),
        page({ id: 'r2', title: 'Acme Release 12.1.1' }),
        page({ id: 'r3', title: 'Highlights', path: ['Home', 'Release Content'] }),
        page({ id: 'verb', title: 'Release a hold on an order' }),
        page({ id: 'api', title: 'Version 2.0 overview' })
      ]),
      'en'
    );

    expect(Object.fromEntries(corpus.pages.map((entry) => [entry.pageId, entry.excluded]))).toEqual({
      r1: 'release-notes',
      r2: 'release-notes',
      r3: 'release-notes',
      verb: null,
      api: null
    });
  });

  it('drops pages in another language and pages too short to teach', () => {
    const corpus = buildCorpus(
      withOrder([
        page({ id: 'fr', title: 'Tableaux de bord', locale: 'fr' }),
        page({ id: 'stub', title: 'Coming soon', content: { format: 'html', text: '<main><h1>Soon</h1></main>' } }),
        page({ id: 'good', title: 'Reports' })
      ]),
      'en'
    );

    expect(Object.fromEntries(corpus.pages.map((entry) => [entry.pageId, entry.excluded]))).toEqual({
      fr: 'other-locale',
      stub: 'too-short',
      good: null
    });
    expect(corpus.pages.find((entry) => entry.pageId === 'stub')!.wordCount).toBeLessThan(MIN_PAGE_WORDS);
  });

  it('counts only the words a page says itself, so a repeated title, a bare link and related links lift no stub', () => {
    const stub = page({
      id: 'stub',
      title: 'Supported providers',
      content: {
        format: 'html',
        text: `<main><h1>Supported providers</h1><p>The providers we support are in this spreadsheet.</p>
          <p>https://files.acme.example/providers.xlsx</p>
          <h2>Related articles</h2><ul>${[
            'Connect an account',
            'Fix a failed login',
            'Move an account',
            'Remove an account'
          ]
            .map((title, index) => `<li><a href="/docs/related-${index}">${title} to another site</a></li>`)
            .join('')}</ul></main>`
      }
    });

    const [entry] = buildCorpus(withOrder([stub]), 'en').pages;

    expect(entry.wordCount).toBe(8);
    expect(entry.excluded).toBe('too-short');
  });

  it('treats a page whose own text is a short caption around an embedded video as too short', () => {
    const caption =
      'Learn how crews log equipment hours, track maintenance and report where each machine is working this week.';
    const video = page({
      id: 'video',
      title: 'Webinar: equipment',
      content: {
        format: 'markdown',
        text: `# Webinar: equipment\n\n## About this webinar\n\n${caption} ${caption}\n\nhttps://video.acme.example/embed/1234\n`
      }
    });
    const guide = page({
      id: 'guide',
      title: 'Track equipment',
      content: {
        format: 'markdown',
        text: `# Track equipment\n\n${`${caption} `.repeat(5)}\n\nhttps://video.acme.example/embed/5678\n`
      }
    });

    const corpus = buildCorpus(withOrder([video, guide]), 'en');

    expect(corpus.pages.map((entry) => [entry.pageId, entry.wordCount < MIN_MEDIA_PAGE_WORDS, entry.excluded])).toEqual(
      [
        ['video', true, 'too-short'],
        ['guide', false, null]
      ]
    );
  });

  it('keeps the newer page where a replacement exists and excludes the older one', () => {
    const corpus = buildCorpus(
      withOrder([
        page({ id: 'old', title: 'Anomaly conditions (OBSOLETE)' }),
        page({ id: 'previous', title: 'Dashboards', updatedAt: '2024-02-01T00:00:00Z' }),
        page({ id: 'current', title: 'Dashboards - NEW', updatedAt: '2026-05-01T00:00:00Z' })
      ]),
      'en'
    );

    expect(corpus.pages.find((entry) => entry.pageId === 'previous')?.excluded).toBe('obsolete');
    expect(corpus.pages.find((entry) => entry.pageId === 'current')?.excluded).toBeNull();
    expect(titleKey('Dashboards - NEW')).toBe(titleKey('Dashboards'));
  });

  it('keeps one page where two carry the same cleaned text, preferring reading order', () => {
    const corpus = buildCorpus(
      withOrder([
        page({ id: 'first', title: 'Reports' }),
        page({ id: 'copy', title: 'Reports', url: 'https://acme.com/docs/reports-copy' }),
        page({ id: 'other', title: 'Dashboards' })
      ]),
      'en'
    );

    expect(corpus.pages.map((entry) => [entry.pageId, entry.excluded])).toEqual([
      ['first', null],
      ['copy', 'duplicate'],
      ['other', null]
    ]);
  });

  it('returns pages in reading order whatever order they were read in', () => {
    const corpus = buildCorpus(
      withOrder([page({ id: 'b', title: 'Reports' }), page({ id: 'a', title: 'Dashboards' })]).map((entry, index) => ({
        ...entry,
        order: index === 0 ? 5 : 1
      })),
      'en'
    );

    expect(corpus.pages.map((entry) => entry.pageId)).toEqual(['a', 'b']);
  });
  it('never excludes product pages whose titles share words with legal, community or release pages', () => {
    const titles = [
      'Scheduling jobs',
      'Payment terms on invoices',
      'Comments on a work order',
      'Privacy settings for technicians',
      'Test your meter connection',
      'Draft invoices',
      'Version 2 API authentication',
      'Press brake maintenance',
      'Migrating from the legacy editor'
    ];
    const corpus = buildCorpus(
      withOrder([
        ...titles.map((title, index) => page({ id: `p${index}`, title })),
        page({ id: 'path', title: 'Create a job', url: 'https://acme.com/help/jobs/create' }),
        page({ id: 'terms', title: 'Glossary', url: 'https://acme.com/docs/terms' })
      ]),
      'en'
    );

    expect(corpus.pages.filter((entry) => entry.excluded).map((entry) => [entry.title, entry.excluded])).toEqual([]);
  });

  it('keeps a blog post from the product site, since the reader already judged it an article', () => {
    const post = page({ id: 'post', title: 'How to plan a shift', url: 'https://acme.com/blog/how-to-plan-a-shift' });

    expect(buildCorpus(withOrder([post]), 'en', { rungs: new Map([['post', 2]]) }).pages[0].excluded).toBeNull();
    expect(buildCorpus(withOrder([post]), 'en').pages[0].excluded).toBe('legal-or-company');
  });

  it('excludes data-processing and German or French legal pages by segment or title', () => {
    const corpus = buildCorpus(
      withOrder([
        page({ id: 'dpa', title: 'Agreement', url: 'https://acme.com/dpa' }),
        page({ id: 'ds', title: 'Seite', url: 'https://acme.com/de/datenschutz' }),
        page({ id: 'ml', title: 'Mentions légales', url: 'https://acme.com/fr/page-1' }),
        page({ id: 'settings', title: 'Privacy settings', url: 'https://acme.com/docs/privacy' })
      ]),
      'en'
    );
    const reasons = Object.fromEntries(corpus.pages.map((entry) => [entry.pageId, entry.excluded]));

    expect(reasons).toMatchObject({ dpa: 'legal-or-company', ds: 'legal-or-company', ml: 'legal-or-company' });
    expect(reasons.settings).toBeNull();
  });

  it('treats a legal word as legal only as a first path segment in documentation, and anywhere on the product site', () => {
    const legal = (url: string, title = 'Seite', productSite = false) =>
      exclusionFor({ url, title, path: [], labels: [] }, { productSite });

    expect(legal('https://help.x.de/einstellungen/datenschutz/export')).toBeNull();
    expect(legal('https://acme.com/settings/legal/holds')).toBeNull();
    expect(legal('https://acme.com/docs/api/dpa')).toBeNull();
    expect(legal('https://acme.com/docs/privacy')).toBeNull();
    expect(legal('https://acme.com/legal/holds')).toBe('legal-or-company');
    expect(legal('https://acme.com/de/datenschutz')).toBe('legal-or-company');
    expect(legal('https://acme.com/privacy')).toBe('legal-or-company');
    expect(legal('https://acme.com/en-us/terms')).toBe('legal-or-company');
    expect(legal('https://acme.com/cookies')).toBe('legal-or-company');
    expect(legal('https://acme.com/company/privacy', 'Seite', true)).toBe('legal-or-company');
    expect(legal('https://acme.com/careers?ref=nav')).toBe('legal-or-company');
    expect(legal('https://acme.com/docs/privacy-policy')).toBe('legal-or-company');
  });

  it('treats a bare legal title as legal', () => {
    const titled = (title: string) =>
      exclusionFor({ url: 'https://acme.com/p/1', title: `${title} | Acme`, path: [], labels: [] });

    expect(['Privacy', 'Terms', 'Cookies', 'Imprint', 'Impressum'].map(titled)).toEqual(
      Array(5).fill('legal-or-company')
    );
    expect(titled('Privacy settings')).toBeNull();
  });

  it('gives the product-site reader globs that match a segment with a query string', () => {
    const globs = pathSegmentGlobs(['careers']);

    expect(globs).toContain('*/careers?*');
    expect(EXCLUDED_PATH_SEGMENTS).toEqual(expect.arrayContaining(['privacy', 'terms', 'cookies', 'datenschutz']));
  });

  it('still excludes legal, company and community pages by their exact titles and URL segments', () => {
    const corpus = buildCorpus(
      withOrder([
        page({ id: 'terms', title: 'Terms of Service | Acme' }),
        page({ id: 'careers', title: 'Careers' }),
        page({ id: 'blog', title: 'Five tips', url: 'https://acme.com/blog/five-tips' }),
        page({ id: 'forum', title: 'Question about meters', url: 'https://acme.com/forums/123' }),
        page({ id: 'changelog', title: 'March', url: 'https://acme.com/docs/changelog/march' })
      ]),
      'en'
    );

    expect(Object.fromEntries(corpus.pages.map((entry) => [entry.pageId, entry.excluded]))).toEqual({
      terms: 'legal-or-company',
      careers: 'legal-or-company',
      blog: 'legal-or-company',
      forum: 'community',
      changelog: 'release-notes'
    });
  });

  it('keeps a page whose language has a region in the corpus language', () => {
    const corpus = buildCorpus(withOrder([page({ id: 'us', title: 'Reports', locale: 'en-US' })]), 'en');

    expect(corpus.pages[0].excluded).toBeNull();
  });

  it('keeps the page for the higher version even when the older version was updated later', () => {
    const corpus = buildCorpus(
      withOrder([
        page({ id: 'v5', title: 'Delete a work order', updatedAt: '2026-03-01T00:00:00Z' }),
        page({ id: 'v6', title: 'Delete a work order (v6)', updatedAt: '2025-01-01T00:00:00Z' }),
        page({ id: 'app-109', title: 'Driver App v109', updatedAt: '2026-02-01T00:00:00Z' }),
        page({ id: 'app-110', title: 'Driver App v110', updatedAt: '2026-01-01T00:00:00Z' })
      ]),
      'en'
    );
    const excludedOf = (id: string) => corpus.pages.find((entry) => entry.pageId === id)?.excluded;

    expect(excludedOf('v6')).toBeNull();
    expect(excludedOf('v5')).toBe('obsolete');
    expect(excludedOf('app-110')).toBeNull();
    expect(excludedOf('app-109')).toBe('obsolete');
  });

  it('treats "new" as a replacement marker only when it is written as one', () => {
    const corpus = buildCorpus(
      withOrder([page({ id: 'a', title: 'Create a job' }), page({ id: 'b', title: 'Create a new job' })]),
      'en'
    );

    expect(corpus.pages.map((entry) => entry.excluded)).toEqual([null, null]);
    expect(titleKey('Create a new job')).not.toBe(titleKey('Create a job'));
    expect(titleKey('Dashboards (New)')).toBe(titleKey('Dashboards'));
  });
});

function localePage(id: string, locale: string, title: string, text: string, order: number): SourcePage {
  return {
    id: `https://acme.com/${locale}/${id}`,
    url: `https://acme.com/${locale}/${id}`,
    title,
    kind: 'page',
    summary: null,
    labels: [],
    parentId: null,
    position: null,
    order,
    depth: 0,
    path: [],
    updatedAt: null,
    locale,
    content: { format: 'html', text: `<main><h1>${title}</h1><p>${text}</p></main>` }
  };
}

describe('corpus language', () => {
  it('chooses the language from distinct material, not from copies of one page', () => {
    const english = 'A dashboard groups the numbers your team watches every single day. '.repeat(18);
    const french = 'Un tableau de bord regroupe les chiffres que votre équipe suit chaque jour. '.repeat(8);
    const pages = [
      localePage('guide', 'en', 'Dashboards', english, 0),
      ...Array.from({ length: 30 }, (_, index) =>
        localePage(`copy-${index}`, 'fr', 'Tableaux de bord', french, index + 1)
      )
    ];

    const corpus = buildCorpus(pages, 'en');

    expect(corpus.locale).toBe('en');
    expect(corpus.pages.find((entry) => entry.title === 'Dashboards')?.excluded).toBeNull();
  });

  it('lets the eligible copy of a text vote for its language when an archived copy comes first', () => {
    const english = 'A dashboard groups the numbers your team watches every single day. '.repeat(10);
    const french = 'Un tableau de bord regroupe les chiffres que votre équipe suit chaque jour. '.repeat(30);
    const archived = { ...localePage('archived', 'fr', 'Tableaux de bord', french, 1), labels: ['Archived'] };
    const pages = [
      localePage('guide', 'en', 'Dashboards', english, 0),
      archived,
      localePage('current', 'fr', 'Tableaux de bord', french, 2)
    ];

    const corpus = buildCorpus(pages, 'en');

    expect(corpus.locale).toBe('fr');
    expect(corpus.pages.find((entry) => entry.url.endsWith('/current'))?.excluded).toBeNull();
  });

  it('counts the words of prose written without spaces', () => {
    const paragraph =
      'ダッシュボードは、チームが毎日確認する数値をまとめて表示します。全員が同じ数字を読むことができます。';
    const guide = localePage('guide', 'ja', 'ダッシュボード', paragraph.repeat(3), 0);
    const stub = localePage('stub', 'ja', '準備中', '近日公開。', 1);

    const corpus = buildCorpus([guide, stub], 'ja');

    expect(corpus.pages.map((entry) => entry.excluded)).toEqual([null, 'too-short']);
  });

  it('keeps two guides with the same words but different screenshots', () => {
    const guide = (id: string, image: string) =>
      page({
        id,
        title: 'Export data',
        url: `https://acme.com/docs/${id}`,
        content: {
          format: 'html',
          text: `<main><h1>Export data</h1><p>${LONG_TEXT} ${LONG_TEXT} ${LONG_TEXT}</p><img src="${image}" alt="The export screen"></main>`
        }
      });

    const corpus = buildCorpus(
      withOrder([guide('web', '/web.png'), guide('mobile', '/mobile.png'), guide('copy', '/web.png')]),
      'en'
    );

    expect(corpus.pages.map((entry) => [entry.pageId, entry.excluded])).toEqual([
      ['web', null],
      ['mobile', null],
      ['copy', 'duplicate']
    ]);
  });

  it('lets a page replace one with the same title only within its own source', () => {
    const pages = withOrder([
      page({ id: 'a', title: 'Export data', url: 'https://help.one.example/a' }),
      page({
        id: 'b',
        title: 'Export data (v2)',
        url: 'https://help.two.example/b',
        content: { format: 'html', text: `<main><p>${LONG_TEXT} ${LONG_TEXT} ${LONG_TEXT} Version two.</p></main>` }
      })
    ]);

    const corpus = buildCorpus(pages, 'en');

    expect(corpus.pages.map((entry) => entry.excluded)).toEqual([null, null]);
  });

  it('keeps the plain minimum for a guide that links to another help page', () => {
    const words = Array.from({ length: 60 }, (_, index) => `word${index}`).join(' ');
    const guide = page({
      id: 'guide',
      title: 'Track equipment',
      content: {
        format: 'markdown',
        text: `# Track equipment\n\n${words}\n\nhttps://help.acme.example/articles/42-maintenance\n`
      }
    });

    const [entry] = buildCorpus(withOrder([guide]), 'en').pages;

    expect(entry.wordCount).toBe(60);
    expect(entry.excluded).toBeNull();
  });
});

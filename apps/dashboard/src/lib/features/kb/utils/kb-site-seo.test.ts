import { describe, expect, it } from 'vitest';
import {
  KB_SITE_NOINDEX,
  KB_SITE_NOINDEX_FOLLOW,
  buildKbArticleJsonLd,
  buildKbHomeJsonLd,
  describeKbPage,
  extractKbFaq,
  resolveKbSiteRobots,
  serializeKbJsonLd,
  toIsoTimestamp,
  truncateKbDescription
} from './kb-site-seo';

const org = { name: 'Halden Academy', url: 'https://halden.example.com/', logoUrl: 'https://cdn.example.com/logo.png' };

describe('resolveKbSiteRobots', () => {
  const noQuery = new URLSearchParams();

  it('indexes a public page with no query state', () => {
    expect(
      resolveKbSiteRobots({ searchIndexing: true, spaceVisibility: 'anyone', searchParams: noQuery })
    ).toBeUndefined();
  });

  it('never indexes a members-only or team page, even when a member renders it', () => {
    expect(resolveKbSiteRobots({ searchIndexing: true, spaceVisibility: 'members', searchParams: noQuery })).toBe(
      KB_SITE_NOINDEX
    );
    expect(resolveKbSiteRobots({ searchIndexing: true, spaceVisibility: 'team', searchParams: noQuery })).toBe(
      KB_SITE_NOINDEX
    );
    expect(resolveKbSiteRobots({ searchIndexing: true, spaceVisibility: null, searchParams: noQuery })).toBe(
      KB_SITE_NOINDEX
    );
  });

  it('noindexes every page when the academy turned indexing off', () => {
    expect(resolveKbSiteRobots({ searchIndexing: false, spaceVisibility: 'anyone', searchParams: noQuery })).toBe(
      KB_SITE_NOINDEX
    );
  });

  it('noindexes search and ask result URLs but follows their links', () => {
    for (const query of ['q=billing', 'ask=how+do+I+reset', 'search=sso', 'query=x']) {
      expect(
        resolveKbSiteRobots({
          searchIndexing: true,
          spaceVisibility: 'anyone',
          searchParams: new URLSearchParams(query)
        })
      ).toBe(KB_SITE_NOINDEX_FOLLOW);
    }
  });

  it('keeps tracking parameters indexable, since the canonical drops them', () => {
    expect(
      resolveKbSiteRobots({
        searchIndexing: true,
        spaceVisibility: 'anyone',
        searchParams: new URLSearchParams('utm_source=newsletter')
      })
    ).toBeUndefined();
  });
});

describe('describeKbPage', () => {
  it('uses the first paragraph, not the headings before it', () => {
    const contents = [
      '<h1>Getting started</h1><h2>Overview</h2><p>Install the <strong>CLI</strong> &amp; sign in.</p><p>Later.</p>'
    ];

    expect(describeKbPage(contents, 'Getting started Overview Install the CLI & sign in. Later.')).toBe(
      'Install the CLI & sign in.'
    );
  });

  it('skips empty paragraphs and blocks', () => {
    expect(describeKbPage([null, '<p> </p><p><br></p>', '<p>Second block text.</p>'], 'fallback')).toBe(
      'Second block text.'
    );
  });

  it('falls back to the plain text when no block has a paragraph', () => {
    expect(describeKbPage(['<ul><li>One</li></ul>'], '  One   two  ')).toBe('One two');
  });

  it('cuts long text at a word boundary within 160 characters', () => {
    const description = truncateKbDescription('word '.repeat(60));

    expect(description.length).toBeLessThanOrEqual(160);
    expect(description.endsWith('word…')).toBe(true);
  });
});

describe('toIsoTimestamp', () => {
  it('reads Postgres timestamps with a short offset', () => {
    expect(toIsoTimestamp('2026-12-20 10:00:00.5+00')).toBe('2026-12-20T10:00:00.500Z');
    expect(toIsoTimestamp('2026-12-20T10:00:00Z')).toBe('2026-12-20T10:00:00.000Z');
    expect(toIsoTimestamp('not a date')).toBeNull();
    expect(toIsoTimestamp(null)).toBeNull();
  });
});

describe('extractKbFaq', () => {
  const faqPage = [
    '<p>Intro.</p><h2>FAQ</h2><h3>Can I export my data?</h3><p>Yes, from Settings.</p>',
    '<h3>Is there a free plan?</h3><p>Yes, for up to <em>20</em> learners.</p><h3>Pricing tiers</h3><p>See pricing.</p><h2>Next steps</h2><h3>Need more help?</h3><p>Contact us.</p>'
  ];

  it('reads questions under an FAQ heading across blocks, stopping at the next section', () => {
    expect(extractKbFaq(faqPage)).toEqual([
      { question: 'Can I export my data?', answer: 'Yes, from Settings.' },
      { question: 'Is there a free plan?', answer: 'Yes, for up to 20 learners.' }
    ]);
  });

  it('returns nothing for a page without an FAQ section or with a single question', () => {
    expect(extractKbFaq(['<h2>Can I export?</h2><p>Yes.</p><h2>Is it free?</h2><p>Yes.</p>'])).toEqual([]);
    expect(extractKbFaq(['<h2>Frequently asked questions</h2><h3>Only one?</h3><p>Yes.</p>'])).toEqual([]);
  });
});

describe('buildKbArticleJsonLd', () => {
  const base = {
    url: 'https://halden.example.com/help/export-data',
    title: 'Export your data',
    description: 'How to export.',
    imageUrl: 'https://images.example.com/cover.jpg',
    updatedAt: '2026-12-20 10:00:00+00',
    org,
    breadcrumbs: [
      { title: 'Halden Academy Help Center', url: 'https://halden.example.com/help' },
      { title: 'Account', url: 'https://halden.example.com/help/account' },
      { title: 'Export your data', url: 'https://halden.example.com/help/export-data' }
    ],
    contents: ['<p>How to export.</p>']
  };

  it('describes the page as an Article published by the academy', () => {
    const [article] = buildKbArticleJsonLd(base);

    expect(article).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: 'Export your data',
      dateModified: '2026-12-20T10:00:00.000Z',
      image: ['https://images.example.com/cover.jpg'],
      mainEntityOfPage: { '@type': 'WebPage', '@id': base.url },
      author: { '@type': 'Organization', name: 'Halden Academy' },
      publisher: { '@type': 'Organization', name: 'Halden Academy', logo: { '@type': 'ImageObject' } }
    });
  });

  it('lists the topic tree as a BreadcrumbList with positions from 1', () => {
    const [, breadcrumbs] = buildKbArticleJsonLd(base);

    expect(breadcrumbs['@type']).toBe('BreadcrumbList');
    expect(breadcrumbs.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Halden Academy Help Center', item: 'https://halden.example.com/help' },
      { '@type': 'ListItem', position: 2, name: 'Account', item: 'https://halden.example.com/help/account' },
      { '@type': 'ListItem', position: 3, name: 'Export your data', item: base.url }
    ]);
  });

  it('adds an FAQPage only when the page has an FAQ section', () => {
    expect(buildKbArticleJsonLd(base)).toHaveLength(2);

    const withFaq = buildKbArticleJsonLd({
      ...base,
      contents: ['<h2>FAQ</h2><h3>One?</h3><p>A.</p><h3>Two?</h3><p>B.</p>']
    });

    expect(withFaq[2]).toEqual({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        { '@type': 'Question', name: 'One?', acceptedAnswer: { '@type': 'Answer', text: 'A.' } },
        { '@type': 'Question', name: 'Two?', acceptedAnswer: { '@type': 'Answer', text: 'B.' } }
      ]
    });
  });
});

describe('buildKbHomeJsonLd', () => {
  it('describes the help home as a WebSite without a SearchAction', () => {
    const [website] = buildKbHomeJsonLd({ url: 'https://halden.example.com/help', name: 'Halden Help', org });

    expect(website).toMatchObject({ '@type': 'WebSite', url: 'https://halden.example.com/help', name: 'Halden Help' });
    expect(website).not.toHaveProperty('potentialAction');
  });
});

describe('serializeKbJsonLd', () => {
  it('escapes markup so a title cannot close the script tag', () => {
    const json = serializeKbJsonLd({ headline: '</script><script>alert(1)</script> & more' });

    expect(json).not.toContain('<');
    expect(json).not.toContain('>');
    expect(JSON.parse(json)).toEqual({ headline: '</script><script>alert(1)</script> & more' });
  });
});

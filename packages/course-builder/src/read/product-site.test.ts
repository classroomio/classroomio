import { describe, expect, it } from 'vitest';
import { sourceScope } from '../scope/scope';
import { articleVerdict, productPageRank, productSiteExclusions, singlePageKind } from './product-site';

function page(title: string, head = '', body = '<p>Text</p>'): string {
  return `<html><head><title>${title}</title>${head}</head><body><main><h1>${title}</h1>${body}</main></body></html>`;
}

function ldJson(value: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(value)}</script>`;
}

describe('productPageRank', () => {
  it('reads the home page first, then the reference pages, then what the product does, then explanations, then articles', () => {
    const ranks = [
      productPageRank('https://acme.com/', '', true),
      productPageRank('https://acme.com/pricing'),
      productPageRank('https://acme.com/company/about'),
      productPageRank('https://acme.com/features/alerts'),
      productPageRank('https://acme.com/faq'),
      productPageRank('https://acme.com/some-page'),
      productPageRank('https://acme.com/blog/hello')
    ];

    for (const [index, rank] of ranks.slice(1).entries()) expect(ranks[index]).toBeLessThan(rank);
  });

  it('uses the text of the link that led to the page when the path says nothing', () => {
    expect(productPageRank('https://acme.com/p/12', 'Features')).toBeLessThan(productPageRank('https://acme.com/p/12'));
    expect(productPageRank('https://acme.com/fr/fonctionnalites')).toBeLessThan(
      productPageRank('https://acme.com/fr/x')
    );
  });

  it('puts a shallower page before a deeper one of the same kind', () => {
    expect(productPageRank('https://acme.com/features')).toBeLessThan(productPageRank('https://acme.com/features/a/b'));
  });
});

describe('singlePageKind', () => {
  it('names pricing, about and contact pages, in any language it knows, and no others', () => {
    expect(singlePageKind('https://acme.com/pricing')).toBe('pricing');
    expect(singlePageKind('https://acme.com/de/preise')).toBe('pricing');
    expect(singlePageKind('https://acme.com/x', 'About us')).toBe('about');
    expect(singlePageKind('https://acme.com/fr/contactez-nous')).toBe('contact');
    expect(singlePageKind('https://acme.com/features/alerts')).toBeNull();
  });
});

describe('productSiteExclusions', () => {
  it('skips legal, careers and press paths but not the blog, and the paths of same-host sibling sources', () => {
    const patterns = productSiteExclusions(['https://acme.com/docs', 'https://help.acme.com/'], 'https://acme.com/');
    const scope = sourceScope('https://acme.com/', { exclude: patterns });
    const matches = (url: string) => scope.exclude.some((pattern) => pattern.test(url));

    expect(matches('https://acme.com/en/datenschutz')).toBe(true);
    expect(matches('https://acme.com/careers/engineer')).toBe(true);
    expect(matches('https://acme.com/careers?ref=nav')).toBe(true);
    expect(matches('https://acme.com/press/launch')).toBe(true);
    expect(matches('https://acme.com/blog/how-to-start')).toBe(false);
    expect(matches('https://acme.com/docs/setup')).toBe(true);
    expect(matches('https://acme.com/docs')).toBe(true);
    expect(matches('https://acme.com/features')).toBe(false);
    expect(matches('https://acme.com/contact')).toBe(false);
    expect(matches('https://acme.com/pricing')).toBe(false);
    expect(matches('https://help.acme.com/anything')).toBe(false);
  });

  it('skips a same-host sibling root reached with a query string', () => {
    const patterns = productSiteExclusions(['https://acme.com/docs'], 'https://acme.com/');
    const scope = sourceScope('https://acme.com/', { exclude: patterns });
    const matches = (url: string) => scope.exclude.some((pattern) => pattern.test(url));

    expect(matches('https://acme.com/docs?ref=nav')).toBe(true);
    expect(matches('https://acme.com/docsite?ref=nav')).toBe(false);
  });
});

describe('articleVerdict', () => {
  it('lets the markup decide first: HowTo and numbered steps explain, NewsArticle reports', () => {
    expect(articleVerdict(page('Setup', ldJson({ '@type': 'HowTo' })), 'Setup', 'https://acme.com/setup')).toBe(
      'explainer'
    );
    expect(
      articleVerdict(
        page('Joining', '', '<ol><li>a</li><li>b</li><li>c</li></ol>'),
        'Joining',
        'https://acme.com/blog/joining'
      )
    ).toBe('explainer');
    expect(
      articleVerdict(page('Quarterly', ldJson({ '@type': 'NewsArticle' })), 'Quarterly results', 'https://acme.com/x')
    ).toBe('news');
  });

  it('judges an article by its title and dated URL when the markup is silent', () => {
    const og = '<meta property="og:type" content="article">';

    expect(articleVerdict(page('Guide', og), 'A guide to safe lifting', 'https://acme.com/guide-lifting')).toBe(
      'explainer'
    );
    expect(articleVerdict(page('News', og), 'Acme announces a new office', 'https://acme.com/office')).toBe('news');
    expect(articleVerdict(page('Update'), 'Spring update', 'https://acme.com/2024/05/spring-update')).toBe('news');
    expect(articleVerdict(page('Thoughts', og), 'Thoughts on weather', 'https://acme.com/thoughts')).toBe('other');
  });

  it('admits every news type it knows as an article, and reads og:type in either attribute order', () => {
    const analysis = page('Quarterly', ldJson({ '@type': 'AnalysisNewsArticle' }));
    const contentFirst = page('Guide', '<meta content="article" property="og:type">');

    expect(articleVerdict(analysis, 'Quarterly', 'https://acme.com/quarterly')).toBe('news');
    expect(articleVerdict(contentFirst, 'A guide to safe lifting', 'https://acme.com/guide-lifting')).toBe('explainer');
  });

  it('never calls a page that is not an article news, wherever its URL sits', () => {
    expect(
      articleVerdict(page('Introducing dashboards'), 'Introducing dashboards', 'https://acme.com/dashboards')
    ).toBe('not-article');
  });
});

describe('singlePageKind', () => {
  it('names pricing, about and contact pages by their whole name', () => {
    expect(singlePageKind('https://acme.com/pricing')).toBe('pricing');
    expect(singlePageKind('https://acme.com/plans-and-pricing')).toBe('pricing');
    expect(singlePageKind('https://acme.com/about-us')).toBe('about');
    expect(singlePageKind('https://acme.com/contact-us')).toBe('contact');
    expect(singlePageKind('https://acme.com/get-in-touch', 'Contact us')).toBe('contact');
  });

  it('decodes a localized slug before naming it', () => {
    expect(singlePageKind('https://acme.com/de/über-uns')).toBe('about');
    expect(singlePageKind('https://acme.com/de/%E0%A4%A')).toBeNull();
  });

  it('leaves product pages whose names only contain such a word', () => {
    expect(singlePageKind('https://acme.com/features/contact-management')).toBeNull();
    expect(singlePageKind('https://acme.com/features/team-collaboration')).toBeNull();
    expect(singlePageKind('https://acme.com/docs/lesson-plans')).toBeNull();
    expect(singlePageKind('https://acme.com/solutions/company-intranet')).toBeNull();
  });
});

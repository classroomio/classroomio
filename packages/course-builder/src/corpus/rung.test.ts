import { describe, expect, it } from 'vitest';

import { productSiteExclusionFor } from './product-site';
import { rungOf, rungOfPage, rungOfSourceKind } from './rung';

describe('rungs', () => {
  it('places documentation on rung 1, the product site and a community on rung 2, and PDFs and videos on rung 3', () => {
    expect(['help-center', 'docs', 'academy'].map(rungOfSourceKind)).toEqual([1, 1, 1]);
    expect(['product-site', 'community'].map(rungOfSourceKind)).toEqual([2, 2]);
    expect(rungOfPage('https://help.acme.com/manual.pdf', 'help-center')).toBe(3);
    expect(rungOfPage('https://www.youtube.com/watch?v=1', 'product-site')).toBe(3);
    expect(rungOfPage('https://help.acme.com/start', 'help-center')).toBe(1);
    expect(rungOf({})).toBe(1);
    expect(rungOf({ rung: 3 })).toBe(3);
  });
});

describe('product site exclusions', () => {
  it('treats pricing as reference only in several languages, by path or title', () => {
    expect(productSiteExclusionFor({ url: 'https://acme.com/pricing', title: 'Plans' })).toBe('pricing');
    expect(productSiteExclusionFor({ url: 'https://acme.de/de/preise', title: 'Seite' })).toBe('pricing');
    expect(productSiteExclusionFor({ url: 'https://acme.com/p/1', title: 'Pricing | Acme' })).toBe('pricing');
  });

  it('drops contact, demo-request and cookie pages, and keeps feature pages', () => {
    expect(productSiteExclusionFor({ url: 'https://acme.com/contact', title: 'Hello' })).toBe('legal-or-company');
    expect(productSiteExclusionFor({ url: 'https://acme.com/x', title: 'Book a demo' })).toBe('legal-or-company');
    expect(
      productSiteExclusionFor({ url: 'https://acme.com/features/pricing-rules', title: 'Price rules' })
    ).toBeNull();
    expect(productSiteExclusionFor({ url: 'https://acme.com/features/alerts', title: 'Alerts' })).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import type { TPublicSitePostPayload } from '@cio/utils/validation/site';

import { buildPostJsonLd, buildPostMeta } from './seo';

function payload(overrides: Partial<TPublicSitePostPayload['post']> = {}): TPublicSitePostPayload {
  return {
    siteId: 'site-1',
    organizationId: 'org-1',
    publishedAt: null,
    theme: { preset: 'minimal', overrides: {} },
    chrome: { profile: { name: 'Acme Academy', sameAs: [] } },
    nav: [{ title: 'Blog', slug: 'blog' }],
    postsPath: 'blog',
    related: [],
    post: {
      id: 'p1',
      slug: 'hello-world',
      title: 'Hello world',
      excerpt: 'A short excerpt',
      cover: { url: '/cover.png', alt: '' },
      publishedAt: '2026-11-01T10:00:00.000Z',
      authorName: 'Ada',
      readMinutes: 3,
      tags: [{ name: 'News', slug: 'news' }],
      body: '<p>Hello there</p>',
      seo: {},
      updatedAt: '2026-11-02T10:00:00.000Z',
      ...overrides
    }
  } as unknown as TPublicSitePostPayload;
}

const input = (post: Partial<TPublicSitePostPayload['post']> = {}) => ({
  payload: payload(post),
  orgName: 'Acme Academy',
  origin: 'https://acme.example.com'
});

describe('buildPostMeta', () => {
  it('builds an article card from the post, its excerpt and cover', () => {
    expect(buildPostMeta(input())).toMatchObject({
      title: 'Hello world | Acme Academy',
      description: 'A short excerpt',
      canonical: 'https://acme.example.com/blog/hello-world',
      ogImage: 'https://acme.example.com/cover.png',
      ogType: 'article',
      publishedTime: '2026-11-01T10:00:00.000Z',
      modifiedTime: '2026-11-02T10:00:00.000Z',
      noindex: false
    });
  });

  it('lets the post SEO fields win and falls back to the body text for the description', () => {
    expect(buildPostMeta(input({ seo: { title: 'Custom', description: 'Custom description' } }))).toMatchObject({
      title: 'Custom',
      description: 'Custom description'
    });
    expect(buildPostMeta(input({ excerpt: null })).description).toBe('Hello there');
  });
});

describe('buildPostJsonLd', () => {
  it('describes an Article under a Home, posts and post breadcrumb', () => {
    const graph = (buildPostJsonLd(input()) as { '@graph': Array<Record<string, unknown>> })['@graph'];
    const article = graph.find((node) => node['@type'] === 'Article');
    const breadcrumb = graph.find((node) => node['@type'] === 'BreadcrumbList') as {
      itemListElement: Array<{ name: string; item: string }>;
    };

    expect(article).toMatchObject({
      headline: 'Hello world',
      datePublished: '2026-11-01T10:00:00.000Z',
      author: { '@type': 'Person', name: 'Ada' },
      keywords: 'News'
    });
    expect(breadcrumb.itemListElement.map((entry) => entry.name)).toEqual(['Acme Academy', 'Blog', 'Hello world']);
    expect(breadcrumb.itemListElement[2]?.item).toBe('https://acme.example.com/blog/hello-world');
  });

  it('emits nothing for a noindex post', () => {
    expect(buildPostJsonLd(input({ seo: { noindex: true } }))).toBeNull();
  });
});

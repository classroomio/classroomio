import { describe, expect, it } from 'vitest';

import {
  SITE_POST_BODY_MAX_LENGTH,
  SITE_POST_TAGS_MAX,
  ZCreateSitePost,
  ZListSitePostsQuery,
  ZPublishSitePostInput,
  ZSiteChrome,
  ZUpdateSitePost,
  ZUpdateSitePostsSettings,
  buildSitePostPath,
  countSitePostWords,
  estimateSitePostReadMinutes,
  getSitePostsHomePath,
  matchSitePostPath,
  readMinutesFromWordCount
} from '../src/validation/site';

const validPost = { title: 'Digital marketing salaries', slug: 'digital-marketing-salaries' };

describe('post content', () => {
  it('fills defaults for everything but the title and slug', () => {
    const parsed = ZUpdateSitePost.parse(validPost);

    expect(parsed).toMatchObject({ excerpt: '', cover: null, body: '', seo: {}, tagIds: [], authorProfileId: null });
  });

  it('lets a new post omit the slug so the service can derive it', () => {
    expect(ZCreateSitePost.safeParse({ title: 'Hello' }).success).toBe(true);
    expect(ZUpdateSitePost.safeParse({ title: 'Hello' }).success).toBe(false);
  });

  it.each([
    ['empty title', { ...validPost, title: '  ' }],
    ['uppercase slug', { ...validPost, slug: 'Bad Slug' }],
    ['slash in slug', { ...validPost, slug: 'a/b' }],
    ['oversized body', { ...validPost, body: 'x'.repeat(SITE_POST_BODY_MAX_LENGTH + 1) }],
    [
      'too many tags',
      { ...validPost, tagIds: Array.from({ length: SITE_POST_TAGS_MAX + 1 }, () => crypto.randomUUID()) }
    ],
    ['non-uuid tag', { ...validPost, tagIds: ['news'] }],
    ['javascript cover', { ...validPost, cover: { url: 'javascript:alert(1)', alt: '' } }],
    ['http cover', { ...validPost, cover: { url: 'http://example.com/a.png', alt: '' } }]
  ])('rejects %s', (_label, input) => {
    expect(ZUpdateSitePost.safeParse(input).success).toBe(false);
  });

  it('accepts an https cover with an asset id', () => {
    const cover = { url: 'https://cdn.example.com/a.png', assetId: crypto.randomUUID(), alt: 'Cover' };

    expect(ZUpdateSitePost.parse({ ...validPost, cover }).cover).toEqual(cover);
  });
});

describe('publishing and listing', () => {
  it('accepts an offset ISO time and rejects anything else', () => {
    expect(ZPublishSitePostInput.safeParse({}).success).toBe(true);
    expect(ZPublishSitePostInput.safeParse({ publishAt: '2026-11-20T09:00:00+01:00' }).success).toBe(true);
    expect(ZPublishSitePostInput.safeParse({ publishAt: 'tomorrow' }).success).toBe(false);
  });

  it('parses the list query with defaults and bounds', () => {
    expect(ZListSitePostsQuery.parse({})).toEqual({ page: 1, limit: 20 });
    expect(ZListSitePostsQuery.parse({ status: 'scheduled', tag: 'career', limit: '5' })).toMatchObject({
      status: 'scheduled',
      tag: 'career',
      limit: 5
    });
    expect(ZListSitePostsQuery.safeParse({ status: 'archived' }).success).toBe(false);
    expect(ZListSitePostsQuery.safeParse({ limit: '1000' }).success).toBe(false);
  });
});

describe('post URLs', () => {
  it('defaults the posts home to blog and keeps a stored choice', () => {
    expect(getSitePostsHomePath(undefined)).toBe('blog');
    expect(getSitePostsHomePath({})).toBe('blog');
    expect(getSitePostsHomePath({ posts: { homePath: 'guides' } })).toBe('guides');
    expect(ZSiteChrome.parse({ posts: {} }).posts?.homePath).toBe('blog');
  });

  it('builds and matches /<home>/<slug>', () => {
    expect(buildSitePostPath('guides/uk', 'pay')).toBe('/guides/uk/pay');
    expect(matchSitePostPath('blog', 'blog/how-to-learn')).toBe('how-to-learn');
    expect(matchSitePostPath('guides/uk', 'guides/uk/pay')).toBe('pay');
  });

  it.each(['blog', 'blog/', 'blog/a/b', 'other/post', 'blogger/post', 'blog/Not-Slug'])(
    'does not match %s as a post under blog',
    (path) => {
      expect(matchSitePostPath('blog', path)).toBeNull();
    }
  );

  it('rejects a reserved posts home', () => {
    expect(ZUpdateSitePostsSettings.safeParse({ homePath: 'blog' }).success).toBe(true);
    expect(ZUpdateSitePostsSettings.safeParse({ homePath: 'login' }).success).toBe(false);
    expect(ZUpdateSitePostsSettings.safeParse({ homePath: '/blog' }).success).toBe(false);
  });
});

describe('read time', () => {
  it('counts words outside tags', () => {
    expect(countSitePostWords('<p>One <strong>two</strong></p><ul><li>three</li></ul>')).toBe(3);
    expect(countSitePostWords('')).toBe(0);
    expect(countSitePostWords('<img src="https://a.test/x.png" alt="two words" />')).toBe(0);
  });

  it('rounds to whole minutes and never goes below one', () => {
    expect(readMinutesFromWordCount(0)).toBe(1);
    expect(readMinutesFromWordCount(219)).toBe(1);
    expect(readMinutesFromWordCount(660)).toBe(3);
    expect(estimateSitePostReadMinutes('<p>' + 'word '.repeat(440) + '</p>')).toBe(2);
  });
});

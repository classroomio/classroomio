import { describe, expect, it } from 'vitest';

import type { SitePostDetail } from '../../utils/types';
import { SitePostDraft } from './post-draft.svelte';

function storedPost(overrides: Partial<SitePostDetail> = {}): SitePostDetail {
  return {
    id: 'post-1',
    slug: 'hello-world',
    path: '/blog/hello-world',
    title: 'Hello world',
    excerpt: 'A summary',
    cover: null,
    body: '<p>Hi</p>',
    seo: { description: 'Meta', ogImage: { url: 'https://cdn.example.com/og.png', alt: '' } },
    status: 'draft',
    publishAt: null,
    authorProfileId: 'author-1',
    authorName: 'Ada',
    tags: [{ id: 'tag-1', name: 'News', slug: 'news' }],
    readMinutes: 1,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
    ...overrides
  } as SitePostDetail;
}

describe('SitePostDraft', () => {
  it('has no changes after load and notices an edit', () => {
    const draft = new SitePostDraft();

    draft.load(storedPost());

    expect(draft.hasChanges).toBe(false);

    draft.excerpt = 'Another summary';

    expect(draft.hasChanges).toBe(true);

    draft.markSaved();

    expect(draft.hasChanges).toBe(false);
  });

  it('derives the slug from the title until the author edits it', () => {
    const draft = new SitePostDraft();

    draft.setTitle('My first post');

    expect(draft.slug).toBe('my-first-post');

    draft.setSlug('custom');
    draft.setTitle('Renamed post');

    expect(draft.slug).toBe('custom');
    expect(draft.resolvedSlug).toBe('custom');
  });

  it('falls back to the title slug when the slug field is cleared', () => {
    const draft = new SitePostDraft();

    draft.setTitle('My first post');
    draft.setSlug('');

    expect(draft.resolvedSlug).toBe('my-first-post');
  });

  it('toggles tags without regard to selection order', () => {
    const draft = new SitePostDraft();

    draft.load(storedPost());
    draft.toggleTag('tag-2');
    draft.toggleTag('tag-2');

    expect(draft.tagIds).toEqual(['tag-1']);
    expect(draft.hasChanges).toBe(false);
  });

  it('builds the save body and keeps SEO fields the form does not edit', () => {
    const draft = new SitePostDraft();

    draft.load(storedPost());
    draft.setTitle('  Hello again  ');
    draft.seoNoindex = true;

    expect(draft.toBody()).toMatchObject({
      title: 'Hello again',
      slug: 'hello-world',
      tagIds: ['tag-1'],
      authorProfileId: 'author-1',
      seo: {
        description: 'Meta',
        noindex: true,
        ogImage: { url: 'https://cdn.example.com/og.png', alt: '' }
      }
    });
  });
});

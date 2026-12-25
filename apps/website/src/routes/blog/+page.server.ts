import { dev } from '$app/environment';
import { getPublishedBlogPosts } from '$lib/server/blog';
import { getChangelog } from '$lib/server/changelog';
import type { BlogPost } from '$lib/utils/types';

export const prerender = false;

/**
 * Renders on every request so the changelog posts come from the KV-cached feed, not from whatever the feed returned
 * at build time. Returns the blog posts and changelog posts as page data, so hydration renders the same list as the
 * server.
 */
export async function load({ platform }) {
  const kv = dev ? null : platform?.env?.CACHE;
  const entries = await getChangelog(kv);

  const changelogPosts: BlogPost[] = entries.map((entry) => ({
    title: entry.title,
    slug: entry.id,
    description: entry.summary ?? '',
    tags: ['Company Update', ...entry.tags],
    author: 'ClassroomIO',
    imageUrl: entry.coverUrl ?? '/blog/best.jpg',
    role: 'Product Updates',
    avatar: '/blog/best.jpg',
    date: entry.publishedAt,
    categories: [],
    published: true,
    source: 'changelog',
    externalUrl: entry.url
  }));

  const posts = getPublishedBlogPosts();

  return { posts, changelogPosts };
}

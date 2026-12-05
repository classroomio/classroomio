import { building } from '$app/environment';
import type { BlogPost, ChangelogEntry } from '$lib/utils/types';

/**
 * Skips the changelog fetch while prerendering: SvelteKit saves every fetched endpoint as a static file, and the
 * build has no UserJot key, so an empty `/api/changelog` would shadow the live endpoint the dashboard relies on.
 */
/** @type {import('./$types').PageLoad} */
export async function load({ fetch }) {
  const [blogResponse, changelogResponse] = await Promise.all([
    fetch('/api/blog'),
    building ? Promise.resolve(null) : fetch('/api/changelog').catch(() => null)
  ]);

  const posts: BlogPost[] = await blogResponse.json();

  let changelogPosts: BlogPost[] = [];

  if (changelogResponse?.ok) {
    const { entries } = (await changelogResponse.json()) as { entries: ChangelogEntry[] };

    changelogPosts = entries.map((entry) => ({
      title: entry.title,
      slug: entry.id,
      description: entry.summary ?? '',
      tags: ['Company Update', ...entry.tags],
      author: 'ClassroomIO',
      imageUrl: entry.coverUrl ?? '/blog/best.jpg',
      role: 'Product Updates',
      avatar: '/blog/best.jpg',
      date: entry.publishedAt,
      categories: [] as BlogPost['categories'],
      published: true,
      source: 'changelog' as const,
      externalUrl: entry.url
    }));
  }

  const allPosts = [...posts, ...changelogPosts].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  return { posts: allPosts };
}

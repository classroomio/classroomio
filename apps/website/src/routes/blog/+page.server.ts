import { building, dev } from '$app/environment';
import { getChangelog } from '$lib/server/changelog';
import type { BlogPost } from '$lib/utils/types';

/**
 * Reads the changelog straight from `getChangelog` instead of fetching `/api/changelog`: a fetch made while
 * prerendering would be saved as a static file and shadow the live endpoint. The result is part of the page data,
 * so hydration renders the same list as the prerender.
 */
export async function load({ platform }) {
  // adapter-cloudflare throws on platform.env.* in prerenderable routes, including under vite dev; only runtime SSR reads KV.
  const kv = building || dev ? null : platform?.env?.CACHE;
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

  return { changelogPosts };
}

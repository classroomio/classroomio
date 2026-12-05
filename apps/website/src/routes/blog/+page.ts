import type { BlogPost } from '$lib/utils/types';

/**
 * Returns blog posts only. Changelog entries are added in the page after mount: a prerender fetch of
 * `/api/changelog` would be saved as a static file and shadow the live endpoint, and loading them here would make
 * hydration render a different list than the prerender.
 */
/** @type {import('./$types').PageLoad} */
export async function load({ fetch }) {
  const blogResponse = await fetch('/api/blog');
  const posts: BlogPost[] = await blogResponse.json();

  return { posts };
}

import type { BlogPost } from '$lib/utils/types';

/** @type {import('./$types').PageLoad} */
export async function load({ fetch, data }) {
  const blogResponse = await fetch('/api/blog');
  const posts: BlogPost[] = await blogResponse.json();

  return { ...data, posts };
}

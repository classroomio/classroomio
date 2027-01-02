import { buildRobotsTxt } from '$features/org/utils/org-site-seo.server';

export const GET = async ({ url, cookies }) => {
  const robots = await buildRobotsTxt(url, cookies);

  return new Response(robots, {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' }
  });
};

import { error } from '@sveltejs/kit';

import { fetchPostPreview } from '$lib/server/api';
import { buildPostViewData } from '$lib/server/page-data';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url }) => {
  const token = url.searchParams.get('token');

  if (!token) error(401, 'Preview link is missing its token');

  const result = await fetchPostPreview(params.postId, token);

  if (!result.ok) error(result.status === 401 ? 401 : 404, 'Preview is not available');

  const payload = result.data;
  const org = {
    id: payload.organizationId,
    name: payload.chrome.profile.name ?? '',
    siteName: null,
    avatarUrl: null,
    favicon: null
  };

  return buildPostViewData({ payload, org, origin: url.origin });
};

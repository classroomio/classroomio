import { error } from '@sveltejs/kit';

import { fetchPreviewPage, fetchPublicCourse } from '$lib/server/api';
import { getSitesConfig } from '$lib/server/config';
import { buildSiteViewData } from '$lib/server/page-data';
import type { SitePagePayload } from '$lib/server/site-request';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url }) => {
  const token = url.searchParams.get('token');

  if (!token) error(401, 'Preview link is missing its token');

  const result = await fetchPreviewPage(params.pageId, token);

  if (!result.ok) error(result.status === 401 ? 401 : 404, 'Preview is not available');

  const payload = result.data as SitePagePayload;
  const org = {
    id: payload.organizationId,
    name: payload.chrome.profile.name ?? '',
    siteName: null,
    avatarUrl: null,
    favicon: null
  };
  const courseSlug = url.searchParams.get('course');
  const courseResult =
    courseSlug && payload.page.kind === 'COURSE_TEMPLATE'
      ? await fetchPublicCourse(payload.organizationId, courseSlug)
      : null;
  const course = courseResult?.ok ? courseResult.data : null;
  const { view } = buildSiteViewData({ payload, org, origin: url.origin, url, course });

  return {
    view,
    token,
    apiData: payload.data,
    previewOrigins: getSitesConfig().previewOrigins
  };
};

import { classroomio } from '$lib/utils/services/api';
import { getApiKeyHeaders, safeServerApi } from '$lib/utils/services/api/server';
import type { GetPublicKbPageSuccess, GetPublicKbSiteSuccess } from './types';

export async function loadPublicKbSite(siteName: string) {
  const result = await safeServerApi<GetPublicKbSiteSuccess>(() =>
    classroomio['org-site'].kb.$get({ query: { siteName } }, getApiKeyHeaders())
  );

  return result.ok ? result.body.data : null;
}

export async function loadPublicKbPage(siteName: string, kbPageSlug: string) {
  const result = await safeServerApi<GetPublicKbPageSuccess>(() =>
    classroomio['org-site'].kb[':kbPageSlug'].$get({ param: { kbPageSlug }, query: { siteName } }, getApiKeyHeaders())
  );

  return result.ok ? result.body.data : null;
}

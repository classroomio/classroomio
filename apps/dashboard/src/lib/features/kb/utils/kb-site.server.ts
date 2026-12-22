import type { Cookies } from '@sveltejs/kit';
import { classroomio, getApiHeaders } from '$lib/utils/services/api';
import { getApiKeyHeaders, safeServerApi } from '$lib/utils/services/api/server';
import type { GetPublicKbPageSuccess, GetPublicKbSiteSuccess } from './types';

/** Server key plus the reader's session cookie, so signed-in members of the academy see member pages. */
function readerHeaders(cookies: Cookies) {
  const session = getApiHeaders(cookies).headers;
  const server = getApiKeyHeaders().headers;

  return { headers: { ...server, cookie: session.cookie } };
}

export async function loadPublicKbSite(siteName: string, cookies: Cookies) {
  const result = await safeServerApi<GetPublicKbSiteSuccess>(() =>
    classroomio['org-site'].kb.$get({ query: { siteName } }, readerHeaders(cookies))
  );

  return result.ok ? result.body.data : null;
}

export async function loadPublicKbPage(siteName: string, kbPageSlug: string, cookies: Cookies) {
  const result = await safeServerApi<GetPublicKbPageSuccess>(() =>
    classroomio['org-site'].kb[':kbPageSlug'].$get(
      { param: { kbPageSlug }, query: { siteName } },
      readerHeaders(cookies)
    )
  );

  return result.ok ? result.body.data : null;
}

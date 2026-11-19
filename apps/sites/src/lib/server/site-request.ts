import type { Cookies } from '@sveltejs/kit';
import { ErrorCodes } from '@cio/utils/errors';
import { hasPlatformSessionCookie } from '@cio/utils/functions';
import {
  matchSitePostPath,
  type TPublicSitePagePayload,
  type TPublicSitePostPayload
} from '@cio/utils/validation/site';

import { fetchPublishedPage, fetchPublishedPost, isNoSiteFailure, type SiteOrganization } from './api';
import { getRequestOrigin, resolveSiteOrganization } from './org-host';

const SITE_PATH_PATTERN = /^[A-Za-z0-9\-._~/]*$/;
const SITE_PATH_MAX_LENGTH = 300;
const MISSING_PAGE_PATH = '_/not-found';
const PLATFORM_COOKIE_FRAGMENT = 'classroomio';

export type SitePagePayload = TPublicSitePagePayload & { page: NonNullable<TPublicSitePagePayload['page']> };

export type SiteRequest =
  | { kind: 'fallback' }
  | {
      kind: 'post';
      org: SiteOrganization;
      payload: TPublicSitePostPayload;
      status: 200;
      cacheable: true;
      origin: string;
    }
  | { kind: 'redirect'; status: 301 | 302; location: string; cacheable: boolean }
  | {
      kind: 'page';
      org: SiteOrganization;
      payload: SitePagePayload;
      status: 200 | 404;
      cacheable: boolean;
      origin: string;
    };

function platformCookieHeader(request: Request): string {
  return (request.headers.get('cookie') ?? '')
    .split(';')
    .map((entry) => entry.trim())
    .filter((entry) => entry.split('=')[0]?.includes(PLATFORM_COOKIE_FRAGMENT))
    .join('; ');
}

function toApiPath(pathname: string): string {
  const path = pathname.replace(/^\/+|\/+$/g, '');

  return SITE_PATH_PATTERN.test(path) && path.length <= SITE_PATH_MAX_LENGTH ? path : MISSING_PAGE_PATH;
}

/**
 * Resolves what a request for a site page should answer: the rendered published page (or the site's not-found page),
 * a redirect, or `fallback` when the host has no published site and the dashboard must handle the request instead.
 * A learners-only page is fetched with the viewer's cookie; a visitor without access is sent to sign in or join.
 */
export async function resolveSiteRequest(request: Request, url: URL, cookies: Cookies): Promise<SiteRequest> {
  const org = await resolveSiteOrganization(request, url, cookies);

  if (!org) return { kind: 'fallback' };

  const apiPath = toApiPath(url.pathname);
  const forwardedFor = request.headers.get('x-forwarded-for');
  let result = await fetchPublishedPage(org.id, apiPath, { forwardedFor });
  let isPrivate = false;

  if (!result.ok && result.code === ErrorCodes.SITE_LEARNERS_ONLY) {
    isPrivate = true;

    if (!hasPlatformSessionCookie(request.headers.get('cookie'))) {
      const redirectPath = encodeURIComponent(url.pathname + url.search);

      return { kind: 'redirect', status: 302, location: `/login?redirect=${redirectPath}`, cacheable: false };
    }

    result = await fetchPublishedPage(org.id, apiPath, { forwardedFor, cookie: platformCookieHeader(request) });

    if (!result.ok && result.code === ErrorCodes.SITE_LEARNERS_ONLY) {
      return { kind: 'redirect', status: 302, location: '/join-academy', cacheable: false };
    }
  }

  if (!result.ok) {
    if (!isNoSiteFailure(result))
      console.error('apps/sites: published page unavailable', result.status, result.message);

    return { kind: 'fallback' };
  }

  const payload = result.data;

  if (payload.redirect) {
    return {
      kind: 'redirect',
      status: payload.redirect.permanent ? 301 : 302,
      location: payload.redirect.toPath,
      cacheable: true
    };
  }

  if (payload.isNotFound) {
    const postSlug = matchSitePostPath(payload.postsPath, apiPath);
    const post = postSlug ? await fetchPublishedPost(org.id, postSlug) : null;

    if (post?.ok) {
      return {
        kind: 'post',
        org,
        payload: post.data,
        status: 200,
        cacheable: true,
        origin: getRequestOrigin(request, url)
      };
    }
  }

  if (!payload.page) return { kind: 'fallback' };

  return {
    kind: 'page',
    org,
    payload: payload as SitePagePayload,
    status: payload.isNotFound ? 404 : 200,
    cacheable: !isPrivate && payload.page.access === 'public',
    origin: getRequestOrigin(request, url)
  };
}

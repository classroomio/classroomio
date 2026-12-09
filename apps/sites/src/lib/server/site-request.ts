import type { Cookies } from '@sveltejs/kit';
import { ErrorCodes } from '@cio/utils/errors';
import {
  SITE_CATALOG_SEGMENT,
  SITE_COURSE_SEGMENT,
  getSiteCoursePathKind,
  hasPlatformSessionCookie,
  isSafeStudentHomePath
} from '@cio/utils/functions';
import {
  matchSitePostPath,
  type TPublicSiteCoursePayload,
  type TPublicSitePagePayload,
  type TPublicSitePostPayload
} from '@cio/utils/validation/site';

import {
  fetchPublicCourse,
  fetchPublishedPage,
  fetchPublishedPost,
  fetchStudentHomePath,
  isNoSiteFailure,
  type SiteOrganization
} from './api';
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
      course: TPublicSiteCoursePayload | null;
    };

function platformCookieHeader(request: Request): string {
  return (request.headers.get('cookie') ?? '')
    .split(';')
    .map((entry) => entry.trim())
    .filter((entry) => entry.split('=')[0]?.includes(PLATFORM_COOKIE_FRAGMENT))
    .join('; ');
}

/**
 * Where a signed-in student of the org lands instead of the site's home page, or null when the home page should render.
 */
async function resolveStudentHomeRedirect(request: Request, org: SiteOrganization): Promise<string | null> {
  if (!org.studentHomePath && !org.studentHomeCourseId) return null;

  const path = await fetchStudentHomePath(org.id, platformCookieHeader(request));

  return path && isSafeStudentHomePath(path) ? path : null;
}

function decodePathSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return '';
  }
}

function toApiPath(pathname: string): string {
  const path = pathname.replace(/^\/+|\/+$/g, '');

  return SITE_PATH_PATTERN.test(path) && path.length <= SITE_PATH_MAX_LENGTH ? path : MISSING_PAGE_PATH;
}

/**
 * Resolves what a request for a site page should answer: the rendered published page (or the site's not-found page),
 * a redirect, or `fallback` when the host has no published site and the dashboard must handle the request instead.
 * A learners-only page is fetched with the viewer's cookie; a visitor without access is sent to sign in or join. A
 * signed-in student of an org with a student home is sent there from the home page, and no signed-in home page is cached.
 */
export async function resolveSiteRequest(request: Request, url: URL, cookies: Cookies): Promise<SiteRequest> {
  const org = await resolveSiteOrganization(request, url, cookies);

  if (!org) return { kind: 'fallback' };

  const courseKind = getSiteCoursePathKind(url.pathname);

  if (courseKind === 'course') return resolveCourseRequest(request, url, org);

  const firstSegment = url.pathname.split('/').filter(Boolean)[0]?.toLowerCase();
  const isPlatformCoursePath = firstSegment === SITE_CATALOG_SEGMENT || firstSegment === SITE_COURSE_SEGMENT;

  if (isPlatformCoursePath && courseKind !== 'catalog') return { kind: 'fallback' };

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
  const isSignedInHome = apiPath === '' && hasPlatformSessionCookie(request.headers.get('cookie'));

  if (isSignedInHome) {
    const studentHomePath = await resolveStudentHomeRedirect(request, org);

    if (studentHomePath) return { kind: 'redirect', status: 302, location: studentHomePath, cacheable: false };
  }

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

  if (courseKind === 'catalog' && payload.page.kind !== 'CATALOG') return { kind: 'fallback' };

  return {
    kind: 'page',
    org,
    payload: payload as SitePagePayload,
    status: payload.isNotFound ? 404 : 200,
    cacheable: !isPrivate && !isSignedInHome && payload.page.access === 'public',
    origin: getRequestOrigin(request, url),
    course: null
  };
}

/**
 * `/course/:slug`: the site's course template page filled with one published course. A host with no published site, or
 * a site without a template page, falls back to the dashboard. An unknown course answers the site's not-found page, and a
 * PUBLIC course sends the visitor to its first lesson, as the dashboard does.
 */
async function resolveCourseRequest(request: Request, url: URL, org: SiteOrganization): Promise<SiteRequest> {
  const slug = decodePathSegment(url.pathname.split('/').filter(Boolean)[1] ?? '');
  const forwardedFor = request.headers.get('x-forwarded-for');
  const [templateResult, courseResult] = await Promise.all([
    fetchPublishedPage(org.id, SITE_COURSE_SEGMENT, { forwardedFor }),
    fetchPublicCourse(org.id, slug, { forwardedFor })
  ]);

  if (!templateResult.ok) {
    if (!isNoSiteFailure(templateResult))
      console.error('apps/sites: course template unavailable', templateResult.status, templateResult.message);

    return { kind: 'fallback' };
  }

  const template = templateResult.data.page;

  if (!template || template.kind !== 'COURSE_TEMPLATE') return { kind: 'fallback' };

  if (!courseResult.ok) {
    console.error('apps/sites: course unavailable', courseResult.status, courseResult.message);

    return { kind: 'fallback' };
  }

  const course = courseResult.data.course;
  const origin = getRequestOrigin(request, url);

  if (!course) {
    const notFound = await fetchPublishedPage(org.id, MISSING_PAGE_PATH, { forwardedFor });

    if (!notFound.ok || !notFound.data.page) return { kind: 'fallback' };

    return {
      kind: 'page',
      org,
      payload: notFound.data as SitePagePayload,
      status: 404,
      cacheable: true,
      origin,
      course: null
    };
  }

  if (course.publicFirstItemSlug) {
    const location = `/course/${encodeURIComponent(course.slug)}/lesson/${encodeURIComponent(course.publicFirstItemSlug)}`;

    return { kind: 'redirect', status: 302, location, cacheable: true };
  }

  return {
    kind: 'page',
    org,
    payload: templateResult.data as SitePagePayload,
    status: 200,
    cacheable: template.access === 'public',
    origin,
    course: courseResult.data
  };
}

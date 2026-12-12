import { ErrorCodes } from '@cio/utils/errors';
import type {
  TPublicSiteCoursePayload,
  TPublicSitePagePayload,
  TPublicSitePostPayload
} from '@cio/utils/validation/site';

import type { SiteFormSubmissionBody } from '$lib/site/types';

import { getSitesConfig } from './config';

const API_TIMEOUT_MS = 8000;

export type ApiResult<TData> =
  | { ok: true; status: number; data: TData }
  | { ok: false; status: number; code: string | null; message: string };

export interface SiteOrganization {
  id: string;
  name: string;
  siteName: string | null;
  avatarUrl: string | null;
  favicon: string | null;
  studentHomePath?: string | null;
  studentHomeCourseId?: string | null;
}

interface ApiCallOptions {
  cookie?: string;
  forwardedFor?: string | null;
  organizationId?: string;
}

/**
 * GET against apps/api with the server key. The key lifts the global rate limit, which would otherwise count every
 * visitor against this server's IP. A cookie is forwarded only when the caller needs the viewer's session.
 */
async function apiGet<TData>(pathAndQuery: string, options: ApiCallOptions = {}): Promise<ApiResult<TData>> {
  const { apiUrl, serverKey } = getSitesConfig();

  if (!apiUrl || !serverKey) {
    console.error('apps/sites: PRIVATE_SERVER_URL and PRIVATE_SERVER_KEY must be set');

    return { ok: false, status: 0, code: null, message: 'API is not configured' };
  }

  const headers: Record<string, string> = { Authorization: `Bearer ${serverKey}`, Accept: 'application/json' };

  if (options.cookie) headers.cookie = options.cookie;
  if (options.forwardedFor) headers['x-forwarded-for'] = options.forwardedFor;
  if (options.organizationId) headers['cio-org-id'] = options.organizationId;

  try {
    const response = await fetch(new URL(pathAndQuery, apiUrl), {
      headers,
      signal: AbortSignal.timeout(API_TIMEOUT_MS)
    });
    const body = (await response.json().catch(() => null)) as {
      success?: boolean;
      data?: TData;
      code?: string;
      error?: string;
    } | null;

    if (response.ok && body?.success) return { ok: true, status: response.status, data: body.data as TData };

    return {
      ok: false,
      status: response.status,
      code: body?.code ?? null,
      message: body?.error ?? response.statusText
    };
  } catch (error) {
    console.error('apps/sites: API request failed', pathAndQuery.split('?')[0], error);

    return { ok: false, status: 0, code: null, message: error instanceof Error ? error.message : 'Request failed' };
  }
}

async function findOrganizations(pathAndQuery: string): Promise<SiteOrganization | null> {
  const result = await apiGet<SiteOrganization[]>(pathAndQuery);

  if (!result.ok) {
    console.error('apps/sites: organization lookup failed', result.status, result.message);

    return null;
  }

  return result.data[0] ?? null;
}

export function findOrganizationBySiteName(siteName: string) {
  return findOrganizations(`/organization?${new URLSearchParams({ siteName })}`);
}

export function findOrganizationByCustomDomain(customDomain: string) {
  return findOrganizations(`/organization?${new URLSearchParams({ customDomain, isCustomDomainVerified: 'true' })}`);
}

export function findFirstOrganization() {
  return findOrganizations('/organization/first');
}

export function fetchPublishedPage(
  organizationId: string,
  path: string,
  options: ApiCallOptions = {}
): Promise<ApiResult<TPublicSitePagePayload>> {
  return apiGet(`/org-site/site/page?${new URLSearchParams({ organizationId, path })}`, options);
}

/**
 * The signed-in viewer's student home in the org, read with their session cookie. Null when they are not a student
 * there, the org has no student home, or the call fails.
 */
export async function fetchStudentHomePath(organizationId: string, cookie: string): Promise<string | null> {
  const result = await apiGet<{ path: string | null }>('/organization/student-home/resolve', {
    cookie,
    organizationId
  });

  return result.ok ? result.data.path : null;
}

export function fetchPublishedPost(organizationId: string, slug: string): Promise<ApiResult<TPublicSitePostPayload>> {
  return apiGet(`/org-site/site/post?${new URLSearchParams({ organizationId, slug })}`);
}

export function fetchPostPreview(postId: string, token: string) {
  return apiGet<TPublicSitePostPayload>(`/org-site/site/post-preview?${new URLSearchParams({ postId, token })}`);
}

export function fetchPublicCourse(
  organizationId: string,
  slug: string,
  options: ApiCallOptions = {}
): Promise<ApiResult<TPublicSiteCoursePayload>> {
  return apiGet(`/org-site/site/course?${new URLSearchParams({ organizationId, slug })}`, options);
}

export function fetchPublishedSitemap(organizationId: string) {
  return apiGet<{ entries: Array<{ path: string; lastModified: string | null }> }>(
    `/org-site/site/sitemap?${new URLSearchParams({ organizationId })}`
  );
}

export function fetchPreviewPage(pageId: string, token: string) {
  return apiGet<TPublicSitePagePayload>(`/org-site/site/preview?${new URLSearchParams({ pageId, token })}`);
}

/**
 * Posts a form submission for visitors who submitted without JavaScript. No server key is sent, so the API's per-IP
 * form limit applies to the visitor's address from `x-forwarded-for`.
 */
export async function submitSiteForm(
  pageId: string,
  blockId: string,
  body: SiteFormSubmissionBody,
  forwardedFor: string | null
): Promise<boolean> {
  const { apiUrl } = getSitesConfig();

  if (!apiUrl) return false;

  try {
    const response = await fetch(new URL(`/org-site/forms/${pageId}/${encodeURIComponent(blockId)}`, apiUrl), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(forwardedFor ? { 'x-forwarded-for': forwardedFor } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(API_TIMEOUT_MS)
    });

    return response.ok;
  } catch (error) {
    console.error('apps/sites: form submission failed', error);

    return false;
  }
}

export function isNoSiteFailure(result: { ok: false; status: number; code: string | null }): boolean {
  return (
    result.code === ErrorCodes.SITE_NOT_PUBLISHED ||
    result.code === ErrorCodes.ORGANIZATION_NOT_FOUND ||
    result.code === ErrorCodes.SITE_NOT_FOUND
  );
}

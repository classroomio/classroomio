import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorCodes } from '@cio/utils/errors';

import { publicCourseFixture } from '../site/course-fixture';

const fetchPublishedPage = vi.fn();
const fetchPublicCourse = vi.fn();
const fetchStudentHomePath = vi.fn();
const resolveSiteOrganization = vi.fn();

vi.mock('./api', async () => {
  const { ErrorCodes: codes } = await import('@cio/utils/errors');

  return {
    fetchPublishedPage: (...args: unknown[]) => fetchPublishedPage(...args),
    fetchPublicCourse: (...args: unknown[]) => fetchPublicCourse(...args),
    fetchStudentHomePath: (...args: unknown[]) => fetchStudentHomePath(...args),
    isNoSiteFailure: (result: { code: string | null }) => result.code === codes.SITE_NOT_PUBLISHED
  };
});

vi.mock('./org-host', () => ({
  resolveSiteOrganization: (...args: unknown[]) => resolveSiteOrganization(...args),
  getRequestOrigin: () => 'https://acme.example.com'
}));

const { resolveSiteRequest } = await import('./site-request');

const org = { id: 'org-1', name: 'Acme', siteName: 'acme', avatarUrl: null, favicon: null };
const cookies = {} as never;

function pagePayload(kind: string, slug: string, overrides: Record<string, unknown> = {}) {
  return {
    ok: true,
    status: 200,
    data: {
      organizationId: org.id,
      redirect: null,
      isNotFound: false,
      page: { id: 'page-' + kind, kind, slug, title: kind, seo: {}, access: 'public', document: { sections: [] } },
      data: {},
      ...overrides
    }
  };
}

const notPublished = { ok: false, status: 404, code: ErrorCodes.SITE_NOT_PUBLISHED, message: 'not published' };

function request(pathname: string, cookie?: string) {
  const url = new URL('https://acme.example.com' + pathname);
  const headers = cookie ? { cookie } : undefined;

  return resolveSiteRequest(new Request(url, { headers }), url, cookies);
}

function coursePayload(course: unknown) {
  return {
    ok: true,
    status: 200,
    data: { organizationId: org.id, organizationName: 'Acme', organizationAvatarUrl: null, course }
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  resolveSiteOrganization.mockResolvedValue(org);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('resolveSiteRequest for /courses', () => {
  it('renders the published catalogue page', async () => {
    fetchPublishedPage.mockResolvedValue(pagePayload('CATALOG', 'courses'));

    const result = await request('/courses');

    expect(fetchPublishedPage).toHaveBeenCalledWith('org-1', 'courses', expect.anything());
    expect(result).toMatchObject({ kind: 'page', status: 200, cacheable: true, course: null });
  });

  it('falls back to the dashboard while the org has no published site', async () => {
    fetchPublishedPage.mockResolvedValue(notPublished);

    expect(await request('/courses')).toEqual({ kind: 'fallback' });
  });

  it('falls back when the snapshot has no catalogue page instead of showing a 404', async () => {
    fetchPublishedPage.mockResolvedValue(pagePayload('NOT_FOUND', '404', { isNotFound: true }));

    expect(await request('/courses')).toEqual({ kind: 'fallback' });
  });

  it('falls back when the host is not an org site', async () => {
    resolveSiteOrganization.mockResolvedValue(null);

    expect(await request('/courses')).toEqual({ kind: 'fallback' });
    expect(fetchPublishedPage).not.toHaveBeenCalled();
  });
});

describe('resolveSiteRequest for /course/:slug', () => {
  it('renders the course template with the course', async () => {
    fetchPublishedPage.mockResolvedValue(pagePayload('COURSE_TEMPLATE', 'course'));
    fetchPublicCourse.mockResolvedValue(coursePayload(publicCourseFixture()));

    const result = await request('/course/intro-to-data');

    expect(fetchPublishedPage).toHaveBeenCalledWith('org-1', 'course', expect.anything());
    expect(fetchPublicCourse).toHaveBeenCalledWith('org-1', 'intro-to-data', expect.anything());
    expect(result).toMatchObject({ kind: 'page', status: 200, course: { course: { slug: 'intro-to-data' } } });
  });

  it('falls back to the dashboard while the org has no published site', async () => {
    fetchPublishedPage.mockResolvedValue(notPublished);
    fetchPublicCourse.mockResolvedValue(coursePayload(publicCourseFixture()));

    expect(await request('/course/intro-to-data')).toEqual({ kind: 'fallback' });
  });

  it('falls back when the published page at the course path is not the template', async () => {
    fetchPublishedPage.mockResolvedValue(pagePayload('NOT_FOUND', '404', { isNotFound: true }));
    fetchPublicCourse.mockResolvedValue(coursePayload(publicCourseFixture()));

    expect(await request('/course/intro-to-data')).toEqual({ kind: 'fallback' });
  });

  it('falls back when the course lookup fails so the dashboard can still serve the course', async () => {
    fetchPublishedPage.mockResolvedValue(pagePayload('COURSE_TEMPLATE', 'course'));
    fetchPublicCourse.mockResolvedValue({ ok: false, status: 0, code: null, message: 'down' });

    expect(await request('/course/intro-to-data')).toEqual({ kind: 'fallback' });
  });

  it('answers the site not-found page with a 404 for an unknown or foreign course', async () => {
    fetchPublishedPage.mockImplementation(async (_orgId: string, path: string) =>
      path === 'course'
        ? pagePayload('COURSE_TEMPLATE', 'course')
        : pagePayload('NOT_FOUND', '404', { isNotFound: true })
    );
    fetchPublicCourse.mockResolvedValue(coursePayload(null));

    const result = await request('/course/someone-elses-course');

    expect(result).toMatchObject({ kind: 'page', status: 404, course: null });
    expect((result as { payload: { page: { kind: string } } }).payload.page.kind).toBe('NOT_FOUND');
  });

  it('sends a PUBLIC course to its first lesson like the dashboard does', async () => {
    fetchPublishedPage.mockResolvedValue(pagePayload('COURSE_TEMPLATE', 'course'));
    fetchPublicCourse.mockResolvedValue(coursePayload(publicCourseFixture({ publicFirstItemSlug: 'welcome' })));

    expect(await request('/course/intro-to-data')).toMatchObject({
      kind: 'redirect',
      status: 302,
      location: '/course/intro-to-data/lesson/welcome'
    });
  });

  it('never renders the template at /course or under /course/:slug/...', async () => {
    fetchPublishedPage.mockResolvedValue(pagePayload('COURSE_TEMPLATE', 'course'));

    for (const pathname of ['/course', '/course/intro-to-data/enroll', '/course/intro-to-data/lesson/welcome']) {
      expect(await request(pathname)).toEqual({ kind: 'fallback' });
    }

    expect(fetchPublicCourse).not.toHaveBeenCalled();
  });
});

describe('resolveSiteRequest for the home page', () => {
  const session = 'classroomio.session_token=abc; theme=dark';
  const orgWithStudentHome = { ...org, studentHomePath: '/lms', studentHomeCourseId: null };

  it('sends a signed-in student to their student home, uncached', async () => {
    resolveSiteOrganization.mockResolvedValue(orgWithStudentHome);
    fetchPublishedPage.mockResolvedValue(pagePayload('HOME', ''));
    fetchStudentHomePath.mockResolvedValue('/lms');

    const result = await request('/', session);

    expect(fetchStudentHomePath).toHaveBeenCalledWith('org-1', 'classroomio.session_token=abc');
    expect(result).toEqual({ kind: 'redirect', status: 302, location: '/lms', cacheable: false });
  });

  it('renders the published home for other signed-in visitors without caching it', async () => {
    resolveSiteOrganization.mockResolvedValue(orgWithStudentHome);
    fetchPublishedPage.mockResolvedValue(pagePayload('HOME', ''));
    fetchStudentHomePath.mockResolvedValue(null);

    expect(await request('/', session)).toMatchObject({ kind: 'page', status: 200, cacheable: false });
  });

  it('never redirects to a student home that is off-site or the home page itself', async () => {
    resolveSiteOrganization.mockResolvedValue(orgWithStudentHome);
    fetchPublishedPage.mockResolvedValue(pagePayload('HOME', ''));

    for (const path of ['//evil.example.com', 'https://evil.example.com', '/']) {
      fetchStudentHomePath.mockResolvedValue(path);

      expect(await request('/', session)).toMatchObject({ kind: 'page' });
    }
  });

  it('skips the student home lookup when the org has none, or the visitor is signed out', async () => {
    fetchPublishedPage.mockResolvedValue(pagePayload('HOME', ''));

    expect(await request('/', session)).toMatchObject({ kind: 'page', cacheable: false });

    resolveSiteOrganization.mockResolvedValue(orgWithStudentHome);

    expect(await request('/')).toMatchObject({ kind: 'page', cacheable: true });
    expect(fetchStudentHomePath).not.toHaveBeenCalled();
  });

  it('leaves the home page to the dashboard while the org has no published site', async () => {
    resolveSiteOrganization.mockResolvedValue(orgWithStudentHome);
    fetchPublishedPage.mockResolvedValue(notPublished);

    expect(await request('/', session)).toEqual({ kind: 'fallback' });
    expect(fetchStudentHomePath).not.toHaveBeenCalled();
  });
});

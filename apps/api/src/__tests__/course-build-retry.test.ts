import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  available: true,
  latest: null as null | { id: string; status: string; scope: Record<string, unknown> },
  latestUnderLock: null as null | { id: string; status: string; scope: Record<string, unknown> },
  courses: [] as Array<{ status: string }>,
  recentBuilds: 1,
  profile: null as null | { id: string; email: string; isEmailVerified: boolean },
  startCourseBuild: vi.fn()
}));

vi.mock('@cio/core/services/onboarding/index', () => ({ isCourseBuildAvailable: () => mocks.available }));
vi.mock('@cio/db/queries/course-build', () => ({
  getLatestCourseBuildJob: async (_organizationId: string, dbClient?: unknown) =>
    dbClient ? mocks.latestUnderLock : mocks.latest,
  listCourseBuildCourses: async () => mocks.courses,
  countCourseBuildJobsSince: async () => mocks.recentBuilds
}));
vi.mock('@cio/db/queries/auth', () => ({
  syncProfileEmailVerificationFromAuthUser: async () => mocks.profile
}));
vi.mock('@cio/core/services/course-builder/build', () => ({ startCourseBuild: mocks.startCourseBuild }));

import { retryLatestCourseBuild } from '@api/services/course-build';

const TX = { tx: true };

describe('retryLatestCourseBuild', () => {
  beforeEach(() => {
    mocks.available = true;
    mocks.latest = { id: 'job-1', status: 'FAILED', scope: { websiteUrl: 'https://acme.com' } };
    mocks.latestUnderLock = mocks.latest;
    mocks.courses = [];
    mocks.recentBuilds = 1;
    mocks.profile = { id: 'user-1', email: 'owner@acme.com', isEmailVerified: true };
    mocks.startCourseBuild.mockReset().mockImplementation(async (_input, options) => {
      await options?.check?.(TX);
      return { id: 'job-2' };
    });
  });

  it('starts a new build with the scope of a build that ended without courses, checked under the start lock', async () => {
    await expect(retryLatestCourseBuild('org-1', 'user-1')).resolves.toEqual({ id: 'job-2' });
    expect(mocks.startCourseBuild).toHaveBeenCalledWith(
      { organizationId: 'org-1', profileId: 'user-1', scope: { websiteUrl: 'https://acme.com' } },
      { check: expect.any(Function) }
    );
  });

  it('refuses when no build exists, one is running, or courses were already created', async () => {
    mocks.latest = null;
    await expect(retryLatestCourseBuild('org-1', 'user-1')).rejects.toMatchObject({ statusCode: 404 });

    mocks.latest = { id: 'job-1', status: 'RUNNING', scope: {} };
    mocks.latestUnderLock = mocks.latest;
    await expect(retryLatestCourseBuild('org-1', 'user-1')).rejects.toMatchObject({ statusCode: 409 });

    mocks.latest = { id: 'job-1', status: 'FAILED', scope: {} };
    mocks.latestUnderLock = mocks.latest;
    mocks.courses = [{ status: 'READY' }];
    await expect(retryLatestCourseBuild('org-1', 'user-1')).rejects.toMatchObject({ statusCode: 409 });
  });

  it('names an unavailable course build apart from a competing retry', async () => {
    mocks.available = false;

    await expect(retryLatestCourseBuild('org-1', 'user-1')).rejects.toMatchObject({
      statusCode: 409,
      code: 'COURSE_BUILD_UNAVAILABLE'
    });
  });

  it('does not retry a canceled build', async () => {
    mocks.latest = { id: 'job-1', status: 'CANCELED', scope: {} };
    mocks.latestUnderLock = mocks.latest;

    await expect(retryLatestCourseBuild('org-1', 'user-1')).rejects.toMatchObject({ statusCode: 409 });
  });

  it('refuses the second of two clicks, whose build is no longer the latest under the lock', async () => {
    mocks.latestUnderLock = { id: 'job-2', status: 'PENDING', scope: {} };

    await expect(retryLatestCourseBuild('org-1', 'user-1')).rejects.toMatchObject({ statusCode: 409 });
  });

  it('caps the builds an organization can start in a day', async () => {
    mocks.recentBuilds = 4;

    await expect(retryLatestCourseBuild('org-1', 'user-1')).rejects.toMatchObject({
      statusCode: 429,
      code: 'COURSE_BUILD_RETRY_LIMIT'
    });
  });

  it('refuses an unverified email before looking at any build', async () => {
    mocks.profile = { id: 'user-1', email: 'owner@acme.com', isEmailVerified: false };

    await expect(retryLatestCourseBuild('org-1', 'user-1')).rejects.toMatchObject({
      statusCode: 403,
      code: 'EMAIL_NOT_VERIFIED'
    });
    expect(mocks.startCourseBuild).not.toHaveBeenCalled();
  });

  it('refuses an actor with no profile', async () => {
    mocks.profile = null;

    await expect(retryLatestCourseBuild('org-1', 'user-1')).rejects.toMatchObject({ code: 'EMAIL_NOT_VERIFIED' });
    expect(mocks.startCourseBuild).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ErrorCodes } from '@cio/utils/errors';

const mocks = vi.hoisted(() => ({
  getActiveOrganizationPlan: vi.fn(),
  countAccountCourses: vi.fn(),
  lockAccountRoot: vi.fn(),
  listAccountOrgIdsFor: vi.fn(),
  listActiveLimitGrants: vi.fn(),
  env: { PUBLIC_IS_SELFHOSTED: 'false' as string | undefined }
}));

vi.mock('@cio/db/drizzle', () => ({ db: {} }));
vi.mock('@cio/db/queries/organization', () => ({ getActiveOrganizationPlan: mocks.getActiveOrganizationPlan }));
vi.mock('@cio/db/queries/limits', () => ({
  countAccountCourses: mocks.countAccountCourses,
  lockAccountRoot: mocks.lockAccountRoot,
  listAccountOrgIdsFor: mocks.listAccountOrgIdsFor,
  listActiveLimitGrants: mocks.listActiveLimitGrants
}));
vi.mock('@cio/core/config/env', () => ({ env: mocks.env }));
vi.mock('@cio/core/services/posthog', () => ({ capturePlanLimitReached: vi.fn() }));

import { assertCourseCapacityOrThrow } from '@cio/core/services/course/course-limit';

describe('assertCourseCapacityOrThrow', () => {
  beforeEach(() => {
    mocks.getActiveOrganizationPlan.mockReset();
    mocks.countAccountCourses.mockReset();
    mocks.lockAccountRoot.mockReset().mockResolvedValue('org-1');
    mocks.listAccountOrgIdsFor.mockReset().mockResolvedValue(['org-1', 'child-1']);
    mocks.listActiveLimitGrants.mockReset().mockResolvedValue({ addons: [], overrides: [] });
    mocks.env.PUBLIC_IS_SELFHOSTED = 'false';
  });

  it('lets a Free org create courses up to five', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue(null);
    mocks.countAccountCourses.mockResolvedValue(4);

    await expect(assertCourseCapacityOrThrow('org-1', 1)).resolves.toBeUndefined();
  });

  it('refuses the sixth course on Free with an upgrade prompt for courses', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'BASIC' });
    mocks.countAccountCourses.mockResolvedValue(5);

    await expect(assertCourseCapacityOrThrow('org-1', 1)).rejects.toMatchObject({
      statusCode: 403,
      code: ErrorCodes.UPGRADE_REQUIRED,
      field: 'courses'
    });
  });

  it('counts courses across the parent and its academies', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue(null);
    mocks.countAccountCourses.mockResolvedValue(0);

    await assertCourseCapacityOrThrow('org-1', 1);

    expect(mocks.countAccountCourses).toHaveBeenCalledWith(['org-1', 'child-1'], expect.anything());
  });

  it('counts the whole batch against the limit', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue(null);
    mocks.countAccountCourses.mockResolvedValue(3);

    await expect(assertCourseCapacityOrThrow('org-1', 2)).resolves.toBeUndefined();
    await expect(assertCourseCapacityOrThrow('org-1', 3)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('never limits paid plans or self-hosted installs', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue({ planName: 'STARTER' });
    await expect(assertCourseCapacityOrThrow('org-1', 50)).resolves.toBeUndefined();
    expect(mocks.countAccountCourses).not.toHaveBeenCalled();

    mocks.env.PUBLIC_IS_SELFHOSTED = 'true';
    mocks.getActiveOrganizationPlan.mockResolvedValue(null);
    await expect(assertCourseCapacityOrThrow('org-1', 50)).resolves.toBeUndefined();
  });

  it('adds an active course override to the Free limit', async () => {
    mocks.getActiveOrganizationPlan.mockResolvedValue(null);
    mocks.countAccountCourses.mockResolvedValue(5);
    mocks.listActiveLimitGrants.mockResolvedValue({ addons: [], overrides: [{ limitKey: 'courses', amount: 10 }] });

    await expect(assertCourseCapacityOrThrow('org-1', 1)).resolves.toBeUndefined();
  });
});

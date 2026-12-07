import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/queries/organization', () => ({ getOrganizationMemberRoleId: vi.fn() }));
vi.mock('@cio/core/services/course-builder/build', () => ({ getLatestCourseBuildSummary: vi.fn() }));
vi.mock('@api/services/course-build', () => ({ retryLatestCourseBuild: vi.fn() }));

import { ROLE } from '@cio/utils/constants';
import { getOrganizationMemberRoleId } from '@cio/db/queries/organization';
import { getLatestCourseBuildSummary } from '@cio/core/services/course-builder/build';
import { retryLatestCourseBuild } from '@api/services/course-build';
import {
  getPublicApiCourseBuildService,
  retryPublicApiCourseBuildService
} from '@api/services/v1/organization/course-build';

const ORG_ID = 'org-1';
const ACTOR_ID = 'actor-1';
const SUMMARY = { id: 'build-1', status: 'FAILED' };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getOrganizationMemberRoleId).mockResolvedValue(ROLE.ADMIN);
  vi.mocked(getLatestCourseBuildSummary).mockResolvedValue(SUMMARY as never);
  vi.mocked(retryLatestCourseBuild).mockResolvedValue({ id: 'build-2', scope: {}, profileId: ACTOR_ID } as never);
});

describe('getPublicApiCourseBuildService', () => {
  it('returns the latest build summary for an org admin', async () => {
    await expect(getPublicApiCourseBuildService(ORG_ID, ACTOR_ID)).resolves.toBe(SUMMARY);
    expect(getLatestCourseBuildSummary).toHaveBeenCalledWith(ORG_ID);
  });

  it('refuses a creator who is not an org admin with 403', async () => {
    vi.mocked(getOrganizationMemberRoleId).mockResolvedValue(ROLE.TUTOR);

    await expect(getPublicApiCourseBuildService(ORG_ID, ACTOR_ID)).rejects.toMatchObject({ statusCode: 403 });
    expect(getLatestCourseBuildSummary).not.toHaveBeenCalled();
  });

  it('refuses a key without a creator with 401', async () => {
    await expect(getPublicApiCourseBuildService(ORG_ID, null)).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe('retryPublicApiCourseBuildService', () => {
  it('starts the retry as the key creator and returns only the new id', async () => {
    await expect(retryPublicApiCourseBuildService(ORG_ID, ACTOR_ID)).resolves.toEqual({ id: 'build-2' });
    expect(retryLatestCourseBuild).toHaveBeenCalledWith(ORG_ID, ACTOR_ID);
  });

  it('refuses a creator who is not an org admin before starting a build', async () => {
    vi.mocked(getOrganizationMemberRoleId).mockResolvedValue(ROLE.STUDENT);

    await expect(retryPublicApiCourseBuildService(ORG_ID, ACTOR_ID)).rejects.toMatchObject({ statusCode: 403 });
    expect(retryLatestCourseBuild).not.toHaveBeenCalled();
  });

  it('refuses a key without a creator with 401', async () => {
    await expect(retryPublicApiCourseBuildService(ORG_ID, null)).rejects.toMatchObject({ statusCode: 401 });
    expect(retryLatestCourseBuild).not.toHaveBeenCalled();
  });
});

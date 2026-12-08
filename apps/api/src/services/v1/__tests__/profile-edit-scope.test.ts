import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getUserOrgRolesMap: vi.fn() }));

vi.mock('@cio/db/queries/organization', () => ({
  getOrganizationMemberIdByOrgAndProfile: vi.fn(),
  getOrganizationMemberRoleId: vi.fn(),
  getOrganizationMembersByNormalizedEmails: vi.fn(),
  getUserOrgRolesMap: mocks.getUserOrgRolesMap
}));
vi.mock('@cio/db/queries/tag', () => ({ getCourseOrganizationId: vi.fn() }));
vi.mock('@cio/db/queries/course', () => ({ getCourseSectionById: vi.fn() }));
vi.mock('@cio/db/queries/lesson', () => ({ getLessonById: vi.fn() }));
vi.mock('@cio/db/queries/group', () => ({
  getGroupMemberIdByCourseAndProfile: vi.fn(),
  isCourseTeamMemberOrOrgAdmin: vi.fn(),
  isUserCourseMemberOrOrgAdmin: vi.fn()
}));
vi.mock('@cio/core/services/course/course', () => ({ ensureProgramCourseAccess: vi.fn() }));

import { assertProfileEditableByOrganization } from '../shared';

describe('assertProfileEditableByOrganization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows editing a profile that belongs only to this organization', async () => {
    mocks.getUserOrgRolesMap.mockResolvedValue({ 'org-a': 1 });

    await expect(assertProfileEditableByOrganization('org-a', 'admin-1', 'profile-1')).resolves.toBeUndefined();
  });

  it('rejects editing a profile that is also a member of another organization', async () => {
    mocks.getUserOrgRolesMap.mockResolvedValue({ 'org-a': 2, 'org-b': 1 });

    await expect(assertProfileEditableByOrganization('org-a', 'admin-1', 'profile-1')).rejects.toMatchObject({
      statusCode: 403
    });
  });

  it('always allows editing your own profile', async () => {
    mocks.getUserOrgRolesMap.mockResolvedValue({ 'org-a': 1, 'org-b': 1 });

    await expect(assertProfileEditableByOrganization('org-a', 'profile-1', 'profile-1')).resolves.toBeUndefined();
    expect(mocks.getUserOrgRolesMap).not.toHaveBeenCalled();
  });
});

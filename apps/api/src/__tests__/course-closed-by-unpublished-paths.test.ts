import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  isCourseGrantedOnlyByUnpublishedPaths: vi.fn(),
  getCourseOrgAdminAccess: vi.fn(),
  getCourseProgramAccess: vi.fn()
}));

vi.mock('@cio/db/drizzle', () => ({ db: {} }));

vi.mock('@cio/db/queries/learning-path', () => ({
  grantCourseAccess: vi.fn(),
  isCourseGrantedOnlyByUnpublishedPaths: mocks.isCourseGrantedOnlyByUnpublishedPaths
}));

vi.mock('@cio/db/queries/group', () => ({
  addGroupMember: vi.fn(),
  createGroup: vi.fn(),
  getCourseOrgAdminAccess: mocks.getCourseOrgAdminAccess,
  getCourseProgramAccess: mocks.getCourseProgramAccess,
  getGroupMemberIdByCourseAndProfile: vi.fn(),
  getGroupMemberIdByGroupAndProfile: vi.fn(),
  insertGroupMembersOnConflictDoNothing: vi.fn()
}));

import { isCourseClosedByUnpublishedPaths } from '@cio/core/services/course/course';

const COURSE_ID = 'course-1';
const PROFILE_ID = 'profile-1';

function programAccess(organizationId: string | null) {
  return { courseId: COURSE_ID, courseGroupId: 'group-1', organizationId, profileEmail: null, roleId: 3 };
}

describe('isCourseClosedByUnpublishedPaths', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isCourseGrantedOnlyByUnpublishedPaths.mockResolvedValue(true);
    mocks.getCourseOrgAdminAccess.mockResolvedValue(null);
    mocks.getCourseProgramAccess.mockResolvedValue(null);
  });

  it('stays open when a published path or another grant opens the course', async () => {
    mocks.isCourseGrantedOnlyByUnpublishedPaths.mockResolvedValue(false);

    await expect(isCourseClosedByUnpublishedPaths(COURSE_ID, PROFILE_ID)).resolves.toBe(false);
    expect(mocks.getCourseOrgAdminAccess).not.toHaveBeenCalled();
    expect(mocks.getCourseProgramAccess).not.toHaveBeenCalled();
  });

  it('closes the course to a student who holds it only through unpublished paths', async () => {
    await expect(isCourseClosedByUnpublishedPaths(COURSE_ID, PROFILE_ID)).resolves.toBe(true);
    expect(mocks.isCourseGrantedOnlyByUnpublishedPaths).toHaveBeenCalledWith(COURSE_ID, PROFILE_ID);
  });

  it('keeps the course open to an org admin enrolled as a path student', async () => {
    mocks.getCourseOrgAdminAccess.mockResolvedValue({ courseGroupId: 'group-1', organizationId: 'org-1' });

    await expect(isCourseClosedByUnpublishedPaths(COURSE_ID, PROFILE_ID)).resolves.toBe(false);
    expect(mocks.getCourseProgramAccess).not.toHaveBeenCalled();
  });

  it('keeps the course open to a member of a program that includes it', async () => {
    mocks.getCourseProgramAccess.mockResolvedValue(programAccess('org-1'));

    await expect(isCourseClosedByUnpublishedPaths(COURSE_ID, PROFILE_ID)).resolves.toBe(false);
  });

  it('ignores program access whose course group has no organization', async () => {
    mocks.getCourseProgramAccess.mockResolvedValue(programAccess(null));

    await expect(isCourseClosedByUnpublishedPaths(COURSE_ID, PROFILE_ID)).resolves.toBe(true);
  });
});

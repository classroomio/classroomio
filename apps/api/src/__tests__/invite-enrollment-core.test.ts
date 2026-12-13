import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/queries/course', () => ({
  getCoursesByGroupIds: vi.fn(),
  getOrgCourseGroups: vi.fn(),
  getEnrollOnlyInLearningPathCourses: vi.fn()
}));

vi.mock('@cio/db/queries/cohort', () => ({
  addCohortMember: vi.fn(),
  getCohortCoursePairsByCohortIds: vi.fn(),
  getCourseIdsByCohortIds: vi.fn(),
  getExistingCohortMembers: vi.fn()
}));

vi.mock('@cio/db/queries/group', () => ({
  enrollUsersInCourseGroups: vi.fn(),
  getGroupMemberByGroupAndProfile: vi.fn(),
  linkPendingStudentGroupMembers: vi.fn()
}));

vi.mock('@cio/db/queries/learning-path', () => ({
  bulkInsertDirectCourseGrants: vi.fn(),
  getOrgLearningPathsByIds: vi.fn(),
  grantCourseAccess: vi.fn()
}));

vi.mock('@cio/core/services/learning-path/enroll-profile-core', () => ({
  enrollProfileCore: vi.fn()
}));

import { getCoursesByGroupIds, getEnrollOnlyInLearningPathCourses, getOrgCourseGroups } from '@cio/db/queries/course';
import { enrollUsersInCourseGroups, linkPendingStudentGroupMembers } from '@cio/db/queries/group';
import { ROLE } from '@cio/utils/constants';
import { enrollOrganizationInviteUserCore } from '@cio/core/services/organization/invite-enrollment';

const tx = {} as never;
const ORG_ID = 'org-1';
const PROFILE_ID = 'profile-1';

type TEnsureCompliance = Parameters<typeof enrollOrganizationInviteUserCore>[1]['ensureCompliance'];

function enrollWithRole(roleId: number, ensureCompliance?: TEnsureCompliance) {
  return enrollOrganizationInviteUserCore(tx, {
    ensureCompliance,
    courseIds: ['course-1'],
    cohortIds: [],
    pathIds: [],
    organizationId: ORG_ID,
    profileId: PROFILE_ID,
    email: 'learner@acme.test',
    roleId
  });
}

describe('enrollOrganizationInviteUserCore', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getEnrollOnlyInLearningPathCourses).mockResolvedValue([]);
    vi.mocked(getOrgCourseGroups).mockResolvedValue([{ courseId: 'course-1', groupId: 'group-1' }] as never);
    vi.mocked(enrollUsersInCourseGroups).mockResolvedValue([]);
    vi.mocked(linkPendingStudentGroupMembers).mockResolvedValue([]);
  });

  it("links a student's email-only course rows before adding course rows for the profile", async () => {
    await enrollWithRole(ROLE.STUDENT);

    expect(linkPendingStudentGroupMembers).toHaveBeenCalledWith(
      { organizationId: ORG_ID, email: 'learner@acme.test', profileId: PROFILE_ID },
      tx
    );
    expect(vi.mocked(linkPendingStudentGroupMembers).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(enrollUsersInCourseGroups).mock.invocationCallOrder[0]
    );
  });

  it('creates compliance records for the course rows it links', async () => {
    const ensureCompliance = vi.fn().mockResolvedValue({ createdCount: 1, createdRecords: [{ id: 'record-1' }] });
    vi.mocked(linkPendingStudentGroupMembers).mockResolvedValue([{ id: 'member-1', groupId: 'group-linked' }] as never);
    vi.mocked(getCoursesByGroupIds).mockResolvedValue([
      { courseId: 'course-linked', groupId: 'group-linked' }
    ] as never);

    const result = await enrollWithRole(ROLE.STUDENT, ensureCompliance);

    expect(getCoursesByGroupIds).toHaveBeenCalledWith(['group-linked'], tx);
    expect(ensureCompliance).toHaveBeenCalledWith(['course-linked'], [PROFILE_ID], tx);
    expect(result.complianceRecords).toContainEqual({ id: 'record-1' });
  });

  it('never links course rows for a staff invite', async () => {
    await enrollWithRole(ROLE.TUTOR);

    expect(linkPendingStudentGroupMembers).not.toHaveBeenCalled();
    expect(enrollUsersInCourseGroups).toHaveBeenCalledOnce();
  });
});

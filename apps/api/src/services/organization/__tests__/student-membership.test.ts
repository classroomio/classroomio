import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/queries/organization', () => ({
  createOrganizationMember: vi.fn(),
  getOrganizationMemberIdByOrgAndProfile: vi.fn(),
  hasLapsedStudentInvite: vi.fn()
}));

vi.mock('@cio/db/queries/organization/invite', () => ({
  linkEmailOnlyOrganizationMember: vi.fn(),
  selectOrganizationMemberByOrgAndNormalizedEmail: vi.fn()
}));

vi.mock('@api/services/organization/student-limit', () => ({
  assertStudentCapacityOrThrow: vi.fn(async () => null)
}));

import {
  createOrganizationMember,
  getOrganizationMemberIdByOrgAndProfile,
  hasLapsedStudentInvite
} from '@cio/db/queries/organization';
import {
  linkEmailOnlyOrganizationMember,
  selectOrganizationMemberByOrgAndNormalizedEmail
} from '@cio/db/queries/organization/invite';
import { assertStudentCapacityOrThrow } from '@api/services/organization/student-limit';
import { ensureStudentOrgMembership } from '@api/services/organization/student-membership';

const TX = {} as never;
const PARAMS = {
  organizationId: 'org-1',
  profileId: 'profile-1',
  normalizedEmail: 'learner@x.com',
  isEmailVerified: true
};

function emailOnlyRow(overrides: { profileId?: string | null; roleId?: number; status?: string } = {}) {
  return {
    id: 42,
    organizationId: 'org-1',
    roleId: 3,
    profileId: null,
    email: 'learner@x.com',
    verified: false,
    status: 'ACTIVE',
    ...overrides
  } as never;
}

describe('ensureStudentOrgMembership', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getOrganizationMemberIdByOrgAndProfile).mockResolvedValue(null);
    vi.mocked(selectOrganizationMemberByOrgAndNormalizedEmail).mockResolvedValue(null as never);
    vi.mocked(hasLapsedStudentInvite).mockResolvedValue(false);
    vi.mocked(linkEmailOnlyOrganizationMember).mockResolvedValue({ id: 42 } as never);
  });

  it('keeps an existing membership without writing', async () => {
    vi.mocked(getOrganizationMemberIdByOrgAndProfile).mockResolvedValue(7);

    const result = await ensureStudentOrgMembership(TX, PARAMS);

    expect(result).toEqual({ createdOrgMember: null, studentMilestoneNotification: null });
    expect(createOrganizationMember).not.toHaveBeenCalled();
    expect(linkEmailOnlyOrganizationMember).not.toHaveBeenCalled();
  });

  it('links an email-only student row to the profile instead of inserting a duplicate', async () => {
    vi.mocked(selectOrganizationMemberByOrgAndNormalizedEmail).mockResolvedValue(emailOnlyRow());

    const result = await ensureStudentOrgMembership(TX, PARAMS);

    expect(linkEmailOnlyOrganizationMember).toHaveBeenCalledWith(TX, {
      memberId: 42,
      organizationId: 'org-1',
      email: 'learner@x.com',
      roleId: 3,
      profileId: 'profile-1'
    });
    expect(createOrganizationMember).not.toHaveBeenCalled();
    expect(assertStudentCapacityOrThrow).not.toHaveBeenCalled();
    expect(result.createdOrgMember).toBeNull();
  });

  it('checks the seat before linking a student whose invite lapsed', async () => {
    vi.mocked(selectOrganizationMemberByOrgAndNormalizedEmail).mockResolvedValue(emailOnlyRow());
    vi.mocked(hasLapsedStudentInvite).mockResolvedValue(true);

    await ensureStudentOrgMembership(TX, PARAMS);

    expect(assertStudentCapacityOrThrow).toHaveBeenCalledWith('org-1', 1, TX, { deferNotification: true });
    expect(linkEmailOnlyOrganizationMember).toHaveBeenCalledTimes(1);
  });

  it('refuses to link the row for an unverified email', async () => {
    vi.mocked(selectOrganizationMemberByOrgAndNormalizedEmail).mockResolvedValue(emailOnlyRow());

    await expect(ensureStudentOrgMembership(TX, { ...PARAMS, isEmailVerified: false })).rejects.toMatchObject({
      statusCode: 403,
      code: 'EMAIL_NOT_VERIFIED'
    });
    expect(linkEmailOnlyOrganizationMember).not.toHaveBeenCalled();
  });

  it('refuses a row already linked to another profile', async () => {
    vi.mocked(selectOrganizationMemberByOrgAndNormalizedEmail).mockResolvedValue(
      emailOnlyRow({ profileId: 'someone-else' })
    );

    await expect(ensureStudentOrgMembership(TX, PARAMS)).rejects.toMatchObject({
      statusCode: 409,
      code: 'ORG_EMAIL_LINKED_TO_OTHER_ACCOUNT'
    });
    expect(linkEmailOnlyOrganizationMember).not.toHaveBeenCalled();
  });

  it('refuses to turn a pending team member into a student', async () => {
    vi.mocked(selectOrganizationMemberByOrgAndNormalizedEmail).mockResolvedValue(emailOnlyRow({ roleId: 2 }));

    await expect(ensureStudentOrgMembership(TX, PARAMS)).rejects.toMatchObject({
      statusCode: 409,
      code: 'ORG_TEAM_INVITE_PENDING'
    });
    expect(linkEmailOnlyOrganizationMember).not.toHaveBeenCalled();
  });

  it.each(['ARCHIVED', 'DEACTIVATED'])('refuses to link a %s member back in', async (status) => {
    vi.mocked(selectOrganizationMemberByOrgAndNormalizedEmail).mockResolvedValue(emailOnlyRow({ status }));

    await expect(ensureStudentOrgMembership(TX, PARAMS)).rejects.toMatchObject({
      statusCode: 409,
      code: 'ORG_MEMBER_ARCHIVED'
    });
    expect(linkEmailOnlyOrganizationMember).not.toHaveBeenCalled();
  });

  it('fails instead of continuing when the row changed before the link', async () => {
    vi.mocked(selectOrganizationMemberByOrgAndNormalizedEmail).mockResolvedValue(emailOnlyRow());
    vi.mocked(linkEmailOnlyOrganizationMember).mockResolvedValue(null);

    await expect(ensureStudentOrgMembership(TX, PARAMS)).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT'
    });
    expect(createOrganizationMember).not.toHaveBeenCalled();
  });

  it('creates a student member after the seat check when no row exists', async () => {
    vi.mocked(createOrganizationMember).mockResolvedValue({ id: 99 } as never);

    const result = await ensureStudentOrgMembership(TX, PARAMS);

    expect(assertStudentCapacityOrThrow).toHaveBeenCalledWith('org-1', 1, TX, { deferNotification: true });
    expect(createOrganizationMember).toHaveBeenCalledWith(
      { organizationId: 'org-1', roleId: 3, profileId: 'profile-1', email: 'learner@x.com', verified: true },
      TX
    );
    expect(result.createdOrgMember).toEqual({ id: 99 });
  });
});

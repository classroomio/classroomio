import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  lockOrganizationForUpdate: vi.fn(),
  getOrganizationMemberRoleId: vi.fn(),
  getOrganizationTeamMemberById: vi.fn(),
  updateOrganizationMemberRole: vi.fn(),
  countOrganizationAdmins: vi.fn(),
  updateActiveOrganizationInviteRoleByEmail: vi.fn(),
  accountAlreadyHoldsTeamSeat: vi.fn(),
  assertTeamMemberCapacityOrThrow: vi.fn()
}));

const TX = { tx: true };

vi.mock('@cio/db/drizzle', () => ({ db: { transaction: vi.fn() } }));

vi.mock('@cio/db/queries/organization', () => ({
  lockOrganizationForUpdate: mocks.lockOrganizationForUpdate,
  getOrganizationMemberRoleId: mocks.getOrganizationMemberRoleId,
  getOrganizationTeamMemberById: mocks.getOrganizationTeamMemberById,
  updateOrganizationMemberRole: mocks.updateOrganizationMemberRole,
  countOrganizationAdmins: mocks.countOrganizationAdmins,
  updateActiveOrganizationInviteRoleByEmail: mocks.updateActiveOrganizationInviteRoleByEmail
}));

vi.mock('@cio/db/queries/auth', () => ({ revokeUserOAuthGrantsInOrganization: vi.fn() }));
vi.mock('@cio/core/services/webhook/emit', () => ({ emitOrganizationMemberUpdatedWebhookEvent: vi.fn() }));
vi.mock('@cio/core/services/webhook/endpoint-cache', () => ({ refreshOrgHasWebhookEndpoints: vi.fn() }));
vi.mock('@cio/core/services/organization/course-roles', () => ({ scheduleCourseRoleReconcile: vi.fn() }));
vi.mock('@api/services/organization/team-role-email', () => ({ sendTeamRoleChangedEmail: vi.fn() }));
vi.mock('@api/services/organization/team-limit', () => ({
  accountAlreadyHoldsTeamSeat: mocks.accountAlreadyHoldsTeamSeat,
  assertTeamMemberCapacityOrThrow: mocks.assertTeamMemberCapacityOrThrow
}));

import { ROLE } from '@cio/utils/constants';
import { applyTeamMemberRoleChange } from '@api/services/organization/team-role';

const student = { id: 5, email: 'a@example.com', verified: true, roleId: ROLE.STUDENT, profileId: 'profile-2' };

describe('applyTeamMemberRoleChange seat accounting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrganizationMemberRoleId.mockResolvedValue(ROLE.ADMIN);
    mocks.getOrganizationTeamMemberById.mockResolvedValue(student);
    mocks.updateOrganizationMemberRole.mockResolvedValue({ ...student, roleId: ROLE.TUTOR });
    mocks.countOrganizationAdmins.mockResolvedValue(1);
    mocks.accountAlreadyHoldsTeamSeat.mockResolvedValue(false);
  });

  it('does not charge a seat when the person already holds one in the account', async () => {
    mocks.accountAlreadyHoldsTeamSeat.mockResolvedValue(true);

    await applyTeamMemberRoleChange('org-b', 5, ROLE.TUTOR, 'actor', TX as never);

    expect(mocks.assertTeamMemberCapacityOrThrow).not.toHaveBeenCalled();
    expect(mocks.updateOrganizationMemberRole).toHaveBeenCalled();
  });

  it('charges a seat when the person holds none', async () => {
    await applyTeamMemberRoleChange('org-b', 5, ROLE.TUTOR, 'actor', TX as never);

    expect(mocks.assertTeamMemberCapacityOrThrow).toHaveBeenCalledWith('org-b', 1, TX);
  });
});

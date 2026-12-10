import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/auth', () => ({
  ensureOrgMembership: vi.fn(),
  findOrCreateUserByEmail: vi.fn()
}));

vi.mock('@cio/db/queries/organization', () => ({
  getActivePendingOrgInviteForEmail: vi.fn(),
  getOrganizationMembersByNormalizedEmails: vi.fn(),
  getUserOrgRolesMap: vi.fn()
}));

vi.mock('@cio/db/queries/auth', () => ({
  setProfileFullnameIfUnset: vi.fn()
}));

vi.mock('@api/services/organization/audience', () => ({
  importAudienceMembers: vi.fn()
}));

import { ensureOrgMembership, findOrCreateUserByEmail } from '@cio/db/auth';
import { setProfileFullnameIfUnset } from '@cio/db/queries/auth';
import {
  getActivePendingOrgInviteForEmail,
  getOrganizationMembersByNormalizedEmails,
  getUserOrgRolesMap
} from '@cio/db/queries/organization';
import { ROLE } from '@cio/utils/constants';
import { ErrorCodes } from '@cio/utils/constants/error-codes';
import type { TAudienceImportRowStatus } from '@cio/utils/validation/organization';
import { importAudienceMembers } from '@api/services/organization/audience';
import { activateOrganizationStudent } from '@api/services/organization/student-activation';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const ACTOR_ID = '33333333-3333-4333-8333-333333333333';
const PROFILE_ID = '66666666-6666-4666-8666-666666666666';
const EMAIL = 'paid@example.com';

function importedRow(status: TAudienceImportRowStatus) {
  vi.mocked(importAudienceMembers).mockResolvedValue({ rows: [{ email: EMAIL, status }] } as never);
}

function memberProfiles(...profileIds: Array<string | null>) {
  for (const profileId of profileIds) {
    vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValueOnce([
      { normalizedEmail: EMAIL, profileId, roleId: ROLE.STUDENT, status: 'ACTIVE', hasLapsedInvite: false }
    ]);
  }
}

describe('activateOrganizationStudent', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    importedRow('ready');
    vi.mocked(findOrCreateUserByEmail).mockResolvedValue({ userId: PROFILE_ID, created: true });
    vi.mocked(getUserOrgRolesMap).mockResolvedValue({ [ORG_ID]: ROLE.STUDENT });
  });

  it('imports without email, creates the account and accepts the invite with the email left unverified', async () => {
    memberProfiles(null, PROFILE_ID);

    await expect(activateOrganizationStudent(ORG_ID, ACTOR_ID, EMAIL, 'public_api')).resolves.toBe(PROFILE_ID);

    expect(importAudienceMembers).toHaveBeenCalledWith(
      ORG_ID,
      expect.objectContaining({ recipients: [{ email: EMAIL }], sendEmail: false }),
      ACTOR_ID,
      'public_api'
    );
    expect(findOrCreateUserByEmail).toHaveBeenCalledWith(EMAIL);
    expect(ensureOrgMembership).toHaveBeenCalledWith(
      PROFILE_ID,
      EMAIL,
      ORG_ID,
      ROLE.STUDENT,
      'admin-activation',
      true,
      {
        markEmailVerified: false
      }
    );
    expect(setProfileFullnameIfUnset).not.toHaveBeenCalled();
  });

  it('imports the given name and gives it to the new account', async () => {
    memberProfiles(null, PROFILE_ID);

    await activateOrganizationStudent(ORG_ID, ACTOR_ID, EMAIL, 'public_api', 'Maya Okafor');

    expect(importAudienceMembers).toHaveBeenCalledWith(
      ORG_ID,
      expect.objectContaining({ recipients: [{ email: EMAIL, name: 'Maya Okafor' }] }),
      ACTOR_ID,
      'public_api'
    );
    expect(setProfileFullnameIfUnset).toHaveBeenCalledWith(PROFILE_ID, 'Maya Okafor');
  });

  it('names the new account from the name stored on the pending invite when none is given', async () => {
    importedRow('already_member');
    memberProfiles(null, PROFILE_ID);
    vi.mocked(getActivePendingOrgInviteForEmail).mockResolvedValue({
      invite: { metadata: { fullname: 'Maya Okafor' } },
      organization: { id: ORG_ID, name: 'Acme', siteName: 'acme' }
    } as never);

    await activateOrganizationStudent(ORG_ID, ACTOR_ID, EMAIL, 'public_api');

    expect(setProfileFullnameIfUnset).toHaveBeenCalledWith(PROFILE_ID, 'Maya Okafor');
  });

  it('renews a pending member and activates them', async () => {
    importedRow('invite_resent');
    memberProfiles(null, PROFILE_ID);

    await expect(activateOrganizationStudent(ORG_ID, ACTOR_ID, EMAIL, 'public_api')).resolves.toBe(PROFILE_ID);

    expect(ensureOrgMembership).toHaveBeenCalledOnce();
  });

  it('uses the existing account the import linked, without creating one', async () => {
    importedRow('already_member');
    memberProfiles(PROFILE_ID);

    await expect(activateOrganizationStudent(ORG_ID, ACTOR_ID, EMAIL, 'public_api')).resolves.toBe(PROFILE_ID);

    expect(findOrCreateUserByEmail).not.toHaveBeenCalled();
    expect(ensureOrgMembership).not.toHaveBeenCalled();
  });

  it('only fills in a missing name on an existing account', async () => {
    importedRow('already_member');
    memberProfiles(PROFILE_ID);

    await activateOrganizationStudent(ORG_ID, ACTOR_ID, EMAIL, 'public_api', 'Maya Okafor');

    expect(setProfileFullnameIfUnset).toHaveBeenCalledWith(PROFILE_ID, 'Maya Okafor');
  });

  it('never names an account that also belongs to another organization', async () => {
    importedRow('already_member');
    memberProfiles(PROFILE_ID);
    vi.mocked(getUserOrgRolesMap).mockResolvedValue({ [ORG_ID]: ROLE.STUDENT, 'other-org': ROLE.ADMIN });

    await activateOrganizationStudent(ORG_ID, ACTOR_ID, EMAIL, 'public_api', 'Maya Okafor');

    expect(setProfileFullnameIfUnset).not.toHaveBeenCalled();
  });

  it('refuses with 403 UPGRADE_REQUIRED when the plan has no seat left', async () => {
    importedRow('over_seat_limit');

    await expect(activateOrganizationStudent(ORG_ID, ACTOR_ID, EMAIL, 'public_api')).rejects.toMatchObject({
      statusCode: 403,
      code: ErrorCodes.UPGRADE_REQUIRED
    });

    expect(findOrCreateUserByEmail).not.toHaveBeenCalled();
  });

  it('refuses a staff email with 409 STAFF_CANNOT_ENROLL', async () => {
    importedRow('is_staff');

    await expect(activateOrganizationStudent(ORG_ID, ACTOR_ID, EMAIL, 'public_api')).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.STAFF_CANNOT_ENROLL
    });

    expect(findOrCreateUserByEmail).not.toHaveBeenCalled();
  });

  it('fails when the membership ends up linked to another account', async () => {
    memberProfiles(null, 'someone-else');

    await expect(activateOrganizationStudent(ORG_ID, ACTOR_ID, EMAIL, 'public_api')).rejects.toMatchObject({
      statusCode: 500,
      code: ErrorCodes.INTERNAL_ERROR
    });
  });
});

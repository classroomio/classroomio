import { ensureOrgMembership, findOrCreateUserByEmail } from '@cio/db/auth';
import { setProfileFullnameIfUnset } from '@cio/db/queries/auth';
import {
  getActivePendingOrgInviteForEmail,
  getOrganizationMembersByNormalizedEmails,
  getUserOrgRolesMap
} from '@cio/db/queries/organization';
import type { TEventSource } from '@cio/core/services/posthog';
import { ROLE } from '@cio/utils/constants';
import type { TAudienceImportRowStatus } from '@cio/utils/validation/organization';

import { importAudienceMembers } from '@api/services/organization/audience';
import { parseFullnameFromInviteMetadata } from '@api/utils/org';
import { AppError, ErrorCodes } from '@api/utils/errors';

function assertImportedForActivation(status: TAudienceImportRowStatus | undefined) {
  if (status === 'is_staff') {
    throw new AppError(
      'This email belongs to an admin or tutor. Add them to the course from the dashboard',
      ErrorCodes.STAFF_CANNOT_ENROLL,
      409,
      'email'
    );
  }

  if (status === 'over_seat_limit') {
    throw new AppError(
      "Your plan's student limit is reached. Upgrade to add more students",
      ErrorCodes.UPGRADE_REQUIRED,
      403
    );
  }

  if (status !== 'ready' && status !== 'invite_resent' && status !== 'already_member') {
    throw new AppError('This email cannot be added to your organization', ErrorCodes.VALIDATION_ERROR, 400, 'email');
  }
}

async function getStudentProfileId(orgId: string, email: string): Promise<string | null> {
  const [member] = await getOrganizationMembersByNormalizedEmails(orgId, [email]);

  return member?.profileId ?? null;
}

async function nameProfileIfOwnedByOrganization(orgId: string, profileId: string, fullname: string | undefined) {
  if (!fullname) return;

  const memberships = await getUserOrgRolesMap(profileId);
  const belongsToOtherOrganization = Object.keys(memberships).some((memberOrgId) => memberOrgId !== orgId);
  if (belongsToOtherOrganization) return;

  await setProfileFullnameIfUnset(profileId, fullname);
}

async function getInvitedFullname(orgId: string, email: string): Promise<string | undefined> {
  const pending = await getActivePendingOrgInviteForEmail(orgId, email);

  return parseFullnameFromInviteMetadata(pending?.invite.metadata);
}

/**
 * Makes `email` an active student of the organization without sending any email: adds them to the audience when
 * needed, which links an existing account, or creates a passwordless account and accepts its pending organization
 * invite. The profile takes `name`, else the name stored on the invite, unless it already has a name of its own or
 * also belongs to another organization.
 * Returns their profile id. Throws on staff emails, a full student plan, or when the membership cannot be linked.
 */
export async function activateOrganizationStudent(
  orgId: string,
  actorId: string,
  email: string,
  source: TEventSource,
  name?: string
): Promise<string> {
  const imported = await importAudienceMembers(
    orgId,
    { recipients: [{ email, name }], allCourses: false, allCohorts: false, allPaths: false, sendEmail: false },
    actorId,
    source
  );
  assertImportedForActivation(imported.rows[0]?.status);

  const fullname = name ?? (await getInvitedFullname(orgId, email));
  const linkedProfileId = await getStudentProfileId(orgId, email);

  if (linkedProfileId) {
    await nameProfileIfOwnedByOrganization(orgId, linkedProfileId, fullname);

    return linkedProfileId;
  }

  const { userId } = await findOrCreateUserByEmail(email);
  await ensureOrgMembership(userId, email, orgId, ROLE.STUDENT, 'admin-activation', true, {
    markEmailVerified: false
  });

  const activatedProfileId = await getStudentProfileId(orgId, email);
  if (activatedProfileId !== userId) {
    throw new AppError('Failed to activate the student. Try again', ErrorCodes.INTERNAL_ERROR, 500, 'email');
  }

  await nameProfileIfOwnedByOrganization(orgId, userId, fullname);

  return userId;
}

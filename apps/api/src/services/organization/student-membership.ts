import { AppError, ErrorCodes } from '@api/utils/errors';
import type { DbOrTxClient } from '@cio/db/drizzle';
import {
  createOrganizationMember,
  getOrganizationMemberIdByOrgAndProfile,
  hasLapsedStudentInvite
} from '@cio/db/queries/organization';
import {
  linkEmailOnlyOrganizationMember,
  selectOrganizationMemberByOrgAndNormalizedEmail
} from '@cio/db/queries/organization/invite';
import type { TOrganizationmember } from '@cio/db/types';
import { ROLE } from '@cio/utils/constants';
import { assertStudentCapacityOrThrow, type StudentMilestoneNotification } from './student-limit';

export interface StudentOrgMembershipResult {
  createdOrgMember: TOrganizationmember | null;
  studentMilestoneNotification: StudentMilestoneNotification | null;
}

interface StudentOrgMembershipParams {
  organizationId: string;
  profileId: string;
  normalizedEmail: string;
  isEmailVerified: boolean;
}

/**
 * Makes the profile a student of the organization inside `tx`: keeps an existing membership, links
 * an email-only student row to the profile, or creates one after the seat check. The milestone
 * email is returned for the caller to send after commit. Linking needs a proven email (403
 * otherwise); a row owned by another profile, a pending team member, a member who is not ACTIVE
 * or a row that changed before the link is a 409.
 */
export async function ensureStudentOrgMembership(
  tx: DbOrTxClient,
  params: StudentOrgMembershipParams
): Promise<StudentOrgMembershipResult> {
  const { organizationId, profileId, normalizedEmail, isEmailVerified } = params;

  const memberIdByProfile = await getOrganizationMemberIdByOrgAndProfile(organizationId, profileId, tx);
  if (memberIdByProfile) {
    return { createdOrgMember: null, studentMilestoneNotification: null };
  }

  const memberByEmail = await selectOrganizationMemberByOrgAndNormalizedEmail(tx, organizationId, normalizedEmail);
  if (memberByEmail) {
    return linkEmailOnlyStudent(tx, memberByEmail, params);
  }

  const studentMilestoneNotification = await assertStudentCapacityOrThrow(organizationId, 1, tx, {
    deferNotification: true
  });
  const createdOrgMember = await createOrganizationMember(
    { organizationId, roleId: ROLE.STUDENT, profileId, email: normalizedEmail, verified: true },
    tx
  );

  return { createdOrgMember, studentMilestoneNotification };
}

async function linkEmailOnlyStudent(
  tx: DbOrTxClient,
  member: TOrganizationmember,
  params: StudentOrgMembershipParams
): Promise<StudentOrgMembershipResult> {
  const { profileId, normalizedEmail, isEmailVerified } = params;

  if (!isEmailVerified) {
    throw new AppError('Verify your email address to join this organization', ErrorCodes.EMAIL_NOT_VERIFIED, 403);
  }

  if (member.profileId) {
    throw new AppError(
      'This email is linked to another account in this organization',
      ErrorCodes.ORG_EMAIL_LINKED_TO_OTHER_ACCOUNT,
      409
    );
  }

  if (member.roleId !== ROLE.STUDENT) {
    throw new AppError(
      'Accept your team invitation to this organization first',
      ErrorCodes.ORG_TEAM_INVITE_PENDING,
      409
    );
  }

  if (member.status !== 'ACTIVE') {
    throw new AppError(
      'Your access to this organization is paused. Contact its admin',
      ErrorCodes.ORG_MEMBER_ARCHIVED,
      409
    );
  }

  const needsSeat = await hasLapsedStudentInvite(member.organizationId, member.id, tx);
  const studentMilestoneNotification = needsSeat
    ? await assertStudentCapacityOrThrow(member.organizationId, 1, tx, { deferNotification: true })
    : null;

  const linkedMember = await linkEmailOnlyOrganizationMember(tx, {
    memberId: member.id,
    organizationId: member.organizationId,
    email: normalizedEmail,
    roleId: ROLE.STUDENT,
    profileId
  });
  if (!linkedMember) {
    throw new AppError('Your organization membership changed. Try again', ErrorCodes.CONFLICT, 409);
  }

  return { createdOrgMember: null, studentMilestoneNotification };
}

import { ROLE } from '@cio/utils/constants';
import {
  getLiveStudentOrgInviteForEmail,
  getOrganizationMembersByNormalizedEmails,
  hasOrganizationInviteEmailBeenSent
} from '@cio/db/queries/organization';
import { parseCourseIdsFromInviteMetadata } from '@cio/utils/functions/invite-metadata';
import { getCourseMemberIdByEmail } from '@cio/db/queries/course/people';
import { db } from '@cio/db/drizzle';
import { getCoursesByGroupIds } from '@cio/db/queries/course';
import { getGroupMemberIdByCourseAndProfile, linkPendingStudentGroupMembers } from '@cio/db/queries/group';
import type { TEventSource } from '@cio/core/services/posthog';
import type { TPublicApiCourseParam, TPublicApiEnrollCourseStudent } from '@cio/utils/validation/public-api';

import type { TAutomationPrincipal } from '@api/utils/automation-principal';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { inviteStudentsToCourseByEmail, type TCourseEmailInviteRecipient } from '@api/services/course/invite';
import { reserveCourseInviteCreation } from '@api/services/course/invite-rate-limit';
import { activateOrganizationStudent } from '@api/services/organization/student-activation';
import {
  emitComplianceEnrollmentEvents,
  ensureComplianceEnrollmentRecordsForProfiles
} from '@api/services/course/compliance';
import { assertCourseAllowsDirectStudentAdd } from '@api/services/course/path-gate';
import { addCourseMemberService } from './members';
import {
  assertAutomationActor,
  assertCourseBelongsToOrganization,
  assertCourseTeamMemberOrOrgAdmin,
  assertOrgAdmin
} from '../shared';

type TInviteToCourseResult = {
  recipient: TCourseEmailInviteRecipient;
  emailFailed: boolean;
};

/**
 * Enrolls `email` as an active student, with an account and organization membership, so progress can be recorded
 * for them at once. Only an org admin may activate. Reports `activated` when this call made the student active and
 * `enrolled` or `already_enrolled` for someone who already was. Course rows added by email before the student had
 * an account are attached to it, with compliance records for them, in one transaction. A path-only course refuses someone who is not
 * already in it, before anyone is activated. `name` names a student this call activates. Never sends an invite; `sendEmail`
 * only controls the course welcome email.
 */
async function enrollActiveCourseStudent(
  orgId: string,
  actorId: string,
  params: TPublicApiCourseParam,
  input: { email: string; sendEmail: boolean; profileId: string | null; name?: string },
  principal: TAutomationPrincipal,
  source: TEventSource
) {
  await assertOrgAdmin(orgId, actorId);

  const { email } = input;
  const courseMemberId = await getCourseMemberIdByEmail(params.courseId, email);

  if (!courseMemberId) {
    await assertCourseAllowsDirectStudentAdd(params.courseId);
  }

  const profileId = input.profileId ?? (await activateOrganizationStudent(orgId, actorId, email, source, input.name));
  const activated = !input.profileId;

  const { existingMemberId, complianceRecords } = await db.transaction(async (tx) => {
    const linkedMembers = await linkPendingStudentGroupMembers({ organizationId: orgId, email, profileId }, tx);
    const linkedCourses = await getCoursesByGroupIds(
      linkedMembers.map((member) => member.groupId),
      tx
    );
    const memberId = await getGroupMemberIdByCourseAndProfile(params.courseId, profileId, tx);
    const linkedCourseIds = linkedCourses.map((course) => course.courseId);
    const complianceCourseIds = [...new Set(memberId ? [params.courseId, ...linkedCourseIds] : linkedCourseIds)];

    if (complianceCourseIds.length === 0) {
      return { existingMemberId: memberId, complianceRecords: [] };
    }

    const compliance = await ensureComplianceEnrollmentRecordsForProfiles(complianceCourseIds, [profileId], tx);

    return { existingMemberId: memberId, complianceRecords: compliance.createdRecords };
  });

  await emitComplianceEnrollmentEvents(complianceRecords);

  if (existingMemberId) {
    const status = activated ? ('activated' as const) : ('already_enrolled' as const);

    return { status, memberId: existingMemberId, inviteId: null, inviteKind: null, inviteLink: null, email };
  }

  const member = await addCourseMemberService(
    orgId,
    actorId,
    params,
    { profileId, email, roleId: ROLE.STUDENT, sendEmail: input.sendEmail },
    source,
    principal.automationKey.id,
    principal.oauthClientId
  );
  const status = activated ? ('activated' as const) : ('enrolled' as const);

  return { status, memberId: member.id, inviteId: null, inviteKind: null, inviteLink: null, email };
}

/**
 * Enrolls `email` as a student. A student who already joined the organization is added directly; anyone else gets
 * the course on their single organization invite (a new email becomes a pending member and takes a seat). Repeating
 * the call changes nothing and reports `already_enrolled` or `already_invited`; with email sending requested, an
 * invite whose email was never queued is sent again instead. A new invite spends the actor's course invite budget,
 * which is given back when nothing is created. Staff and archived members are refused. With `activate`, see
 * `enrollActiveCourseStudent`.
 */
export async function enrollCourseStudentService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiCourseParam,
  payload: TPublicApiEnrollCourseStudent,
  principal: TAutomationPrincipal,
  source: TEventSource = 'public_api'
) {
  assertAutomationActor(actorId);
  await assertCourseBelongsToOrganization(orgId, params.courseId);
  await assertCourseTeamMemberOrOrgAdmin(params.courseId, actorId);

  if (payload.name && !payload.activate) {
    throw new AppError('name can only be set together with activate: true', ErrorCodes.VALIDATION_ERROR, 400, 'name');
  }

  const email = payload.email.trim().toLowerCase();
  const [organizationMember] = await getOrganizationMembersByNormalizedEmails(orgId, [email]);

  if (organizationMember && organizationMember.roleId !== ROLE.STUDENT) {
    throw staffRefusal();
  }

  if (organizationMember && organizationMember.status !== 'ACTIVE') {
    throw archivedRefusal();
  }

  if (payload.activate) {
    const profileId = organizationMember?.profileId ?? null;

    return enrollActiveCourseStudent(
      orgId,
      actorId,
      params,
      { email, sendEmail: payload.sendEmail, profileId, name: payload.name },
      principal,
      source
    );
  }

  const existingMemberId = await getCourseMemberIdByEmail(params.courseId, email);

  if (existingMemberId) {
    return {
      status: 'already_enrolled' as const,
      memberId: existingMemberId,
      inviteId: null,
      inviteKind: null,
      inviteLink: null,
      email
    };
  }

  if (organizationMember?.profileId) {
    const member = await addCourseMemberService(
      orgId,
      actorId,
      params,
      { email, roleId: ROLE.STUDENT, sendEmail: payload.sendEmail },
      source,
      principal.automationKey.id,
      principal.oauthClientId
    );

    return {
      status: 'enrolled' as const,
      memberId: member.id,
      inviteId: null,
      inviteKind: null,
      inviteLink: null,
      email
    };
  }

  const releaseInviteBudget = await reserveInviteBudgetUnlessInvited(orgId, actorId, params.courseId, email);
  let invited: TInviteToCourseResult;
  try {
    invited = await inviteToCourse(params.courseId, actorId, email, payload.sendEmail, source, 'when-changed');

    if (invited.recipient.status === 'already_invited' && payload.sendEmail && invited.recipient.inviteId) {
      const emailQueued = await hasOrganizationInviteEmailBeenSent(invited.recipient.inviteId);
      if (!emailQueued) {
        invited = await inviteToCourse(params.courseId, actorId, email, true, source, 'always');
      }
    }
  } catch (error) {
    await releaseInviteBudget();
    throw error;
  }

  const { recipient } = invited;
  if (recipient.status !== 'invited') {
    await releaseInviteBudget();
  }

  if (invited.emailFailed) {
    throw new AppError('Failed to send the course invitation email', ErrorCodes.INTERNAL_ERROR, 500, 'email');
  }

  if (recipient.status === 'enrolled' || recipient.status === 'already_enrolled') {
    const memberId = await getCourseMemberIdByEmail(params.courseId, email);

    return {
      status: recipient.status,
      memberId,
      inviteId: null,
      inviteKind: null,
      inviteLink: null,
      email
    };
  }

  return toEnrollmentResult(recipient, email);
}

/**
 * Reserves the actor's course invite budget unless `email`'s live invite already carries the course, so a repeat
 * call that only reports `already_invited` is never refused for being over the limit.
 * @returns A function that gives the reservation back (a no-op when nothing was reserved)
 */
async function reserveInviteBudgetUnlessInvited(
  orgId: string,
  actorId: string,
  courseId: string,
  email: string
): Promise<() => Promise<void>> {
  const liveInvite = await getLiveStudentOrgInviteForEmail(orgId, email);
  const invitedCourseIds = liveInvite ? parseCourseIdsFromInviteMetadata(liveInvite.metadata) : [];
  if (invitedCourseIds.includes(courseId)) return async () => {};

  return reserveCourseInviteCreation(actorId, courseId);
}

function staffRefusal(): AppError {
  return new AppError(
    'This email belongs to an admin or tutor. Add them to the course from the dashboard',
    ErrorCodes.STAFF_CANNOT_ENROLL,
    409,
    'email'
  );
}

function archivedRefusal(): AppError {
  return new AppError(
    'This email belongs to an archived organization member. Restore them in the dashboard before enrolling',
    ErrorCodes.ORG_MEMBER_ARCHIVED,
    409,
    'email'
  );
}

async function inviteToCourse(
  courseId: string,
  actorId: string,
  email: string,
  sendEmail: boolean,
  source: TEventSource,
  reissue: 'always' | 'when-changed'
): Promise<TInviteToCourseResult> {
  const { recipients, emailsFailed } = await inviteStudentsToCourseByEmail(courseId, actorId, [email], {
    sendEmail,
    reissue,
    includeInviteLinks: true,
    source,
    inviteSource: 'V1_ENROLLMENT'
  });
  const [recipient] = recipients;
  if (!recipient) {
    throw new AppError('Failed to invite this student', ErrorCodes.INTERNAL_ERROR, 500, 'email');
  }

  return { recipient, emailFailed: sendEmail && emailsFailed > 0 };
}

function toEnrollmentResult(recipient: TCourseEmailInviteRecipient, email: string) {
  switch (recipient.status) {
    case 'invited':
    case 'already_invited':
      return {
        status: recipient.status,
        memberId: null,
        inviteId: recipient.inviteId,
        inviteKind: 'organization' as const,
        inviteLink: recipient.inviteLink,
        email
      };
    case 'is_staff':
      throw staffRefusal();
    case 'archived':
      throw archivedRefusal();
    case 'over_seat_limit':
      throw new AppError('Your plan has no student seats left', ErrorCodes.UPGRADE_REQUIRED, 403);
    default:
      throw new AppError('Failed to invite this student', ErrorCodes.INTERNAL_ERROR, 500, 'email');
  }
}

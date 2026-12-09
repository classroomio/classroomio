import { ROLE } from '@cio/utils/constants';
import { db } from '@cio/db/drizzle';
import { getOrganizationMembersByNormalizedEmails } from '@cio/db/queries/organization';
import { getCoursesByGroupIds } from '@cio/db/queries/course';
import { getCourseMemberIdByEmail } from '@cio/db/queries/course/people';
import { getGroupMemberIdByCourseAndProfile, linkPendingStudentGroupMembers } from '@cio/db/queries/group';
import {
  deleteCourseInvite,
  findActiveCourseInviteIdForEmail,
  listCourseInviteAuditStatsForInvites,
  revokeCourseInvite
} from '@cio/db/queries/course/invite';
import type { TEventSource } from '@cio/core/services/posthog';
import type { TPublicApiCourseParam, TPublicApiEnrollCourseStudent } from '@cio/utils/validation/public-api';

import type { TAutomationPrincipal } from '@api/utils/automation-principal';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { createEmailInviteAndSend, resolveCourseInviteContext } from '@api/services/course/invite';
import type { TCreateEmailInviteResult } from '@api/services/course/invite';
import { reserveCourseInviteCreation } from '@api/services/course/invite-rate-limit';
import { captureLearnerInvited } from '@api/services/product-events';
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

const ENROLLMENT_INVITE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Confirms the invite's email was actually queued before reporting it as
 * invited. Without this, an invite whose send failed (or was never attempted)
 * would keep answering `already_invited` forever while the student gets nothing.
 */
async function assertInviteEmailQueued(courseId: string, inviteId: string): Promise<void> {
  const stats = await listCourseInviteAuditStatsForInvites(courseId, [inviteId]);
  const sent = stats.some((row) => row.inviteId === inviteId && row.eventType === 'EMAIL_SENT' && row.count > 0);

  if (!sent) {
    throw new AppError(
      'The course invitation email was never queued for this invite. Revoke the invite and try again',
      ErrorCodes.INTERNAL_ERROR,
      500,
      'email'
    );
  }
}

/**
 * Removes a just-created invite whose email could not be queued, so a retry
 * creates a fresh invite instead of reusing the dead one. Revocation keeps the
 * audit trail; deletion is the fallback when revocation itself fails.
 */
async function removeUnsentInvite(courseId: string, inviteId: string, actorId: string): Promise<void> {
  try {
    await revokeCourseInvite(courseId, inviteId, actorId);

    return;
  } catch (revokeError) {
    console.error('Enrollment invite revoke failed, deleting instead:', { inviteId, error: revokeError });
  }

  try {
    await deleteCourseInvite(courseId, inviteId);
  } catch (deleteError) {
    console.error('Enrollment invite cleanup failed:', { inviteId, error: deleteError });
  }
}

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

    return { status, memberId: existingMemberId, inviteId: null, inviteLink: null, email };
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

  return { status, memberId: member.id, inviteId: null, inviteLink: null, email };
}

/**
 * Enrolls `email` as a student: an existing organization student is added directly, someone new gets a single-use
 * invite. Repeating the call changes nothing and reports `already_enrolled` or `already_invited`. A new invite
 * spends the actor's course invite budget: it is reserved first so over-limit callers are rejected before any
 * reads, and every path that creates nothing gives it back. Archived organization members are refused instead of
 * gaining a course seat they cannot use. When the invitation email cannot be queued, the fresh invite is removed
 * and the call fails, so a retry sends a new email instead of reporting `already_invited`. An `already_invited`
 * answer with email sending requested is only returned for invites whose email was actually queued; anything else
 * fails loudly instead of pretending the student was notified. With `activate`, see `enrollActiveCourseStudent`.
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
    throw new AppError(
      'This email belongs to an admin or tutor. Add them to the course from the dashboard',
      ErrorCodes.STAFF_CANNOT_ENROLL,
      409,
      'email'
    );
  }

  if (organizationMember && organizationMember.status !== 'ACTIVE') {
    throw new AppError(
      'This email belongs to an archived organization member. Restore them in the dashboard before enrolling',
      ErrorCodes.ORG_MEMBER_ARCHIVED,
      409,
      'email'
    );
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
    return { status: 'already_enrolled' as const, memberId: existingMemberId, inviteId: null, inviteLink: null, email };
  }

  if (organizationMember) {
    const member = await addCourseMemberService(
      orgId,
      actorId,
      params,
      { email, roleId: ROLE.STUDENT, sendEmail: payload.sendEmail },
      source,
      principal.automationKey.id,
      principal.oauthClientId
    );

    return { status: 'enrolled' as const, memberId: member.id, inviteId: null, inviteLink: null, email };
  }

  const activeInviteId = await findActiveCourseInviteIdForEmail(params.courseId, email);

  if (activeInviteId) {
    if (payload.sendEmail) {
      await assertInviteEmailQueued(params.courseId, activeInviteId);
    }

    return { status: 'already_invited' as const, memberId: null, inviteId: activeInviteId, inviteLink: null, email };
  }

  const releaseInviteBudget = await reserveCourseInviteCreation(actorId, params.courseId);
  let budgetReleased = false;
  const releaseBudgetOnce = async () => {
    if (budgetReleased) return;
    budgetReleased = true;
    await releaseInviteBudget();
  };

  try {
    const context = await resolveCourseInviteContext(params.courseId);
    const expiresAt = new Date(Date.now() + ENROLLMENT_INVITE_TTL_MS).toISOString();
    const invite: TCreateEmailInviteResult = await createEmailInviteAndSend({
      courseId: params.courseId,
      createdByProfileId: actorId,
      recipientEmail: email,
      policy: { expiresAt, maxUses: 1 },
      orgName: context.orgName,
      organizationId: context.organizationId,
      courseName: context.courseName,
      courseSlug: context.courseSlug,
      org: context.org,
      branding: context.branding,
      shouldSend: payload.sendEmail,
      reuseActiveInvite: true
    });

    if (!invite.created) {
      await releaseBudgetOnce();

      if (payload.sendEmail && invite.inviteId) {
        await assertInviteEmailQueued(params.courseId, invite.inviteId);
      }

      return {
        status: 'already_invited' as const,
        memberId: null,
        inviteId: invite.inviteId,
        inviteLink: null,
        email
      };
    }

    if (payload.sendEmail && invite.error) {
      await removeUnsentInvite(params.courseId, invite.inviteId, actorId);
      await releaseBudgetOnce();
      throw new AppError('Failed to send the course invitation email', ErrorCodes.INTERNAL_ERROR, 500, 'email');
    }

    captureLearnerInvited({
      profileId: actorId,
      orgId,
      target: 'course',
      inviteType: 'email',
      count: 1,
      courseId: params.courseId,
      source
    });

    return {
      status: 'invited' as const,
      memberId: null,
      inviteId: invite.inviteId,
      inviteLink: invite.invite?.inviteLink ?? null,
      email
    };
  } catch (error) {
    await releaseBudgetOnce();
    throw error;
  }
}

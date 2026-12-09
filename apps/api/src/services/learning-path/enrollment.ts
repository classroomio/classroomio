import { AppError, ErrorCodes } from '@api/utils/errors';
import { ROLE } from '@cio/utils/constants';
import { isPathPaid } from '@cio/utils/validation/learning-path';
import { db } from '@cio/db/drizzle';
import {
  getLinkedCourseIdsInPath,
  getMemberByPathAndProfile,
  pathHasPrivateCourse
} from '@cio/db/queries/learning-path';
import { getOrganizationById, getOrganizationMemberIdByOrgAndProfile } from '@cio/db/queries/organization';
import { getOrganizationCanRemoveBranding } from '@cio/db/queries/organization/branding';
import { getProfileById } from '@cio/db/queries/auth';
import type { TLearningPathMember } from '@cio/db/types';

import { resolveLearningPath } from './learning-path';
import { enrollProfileInLearningPath } from './member-management';
import { ensureComplianceEnrollmentRecordsForProfiles } from '@api/services/course/compliance';
import { sendLearningPathWelcomeEmail } from './email';
import { scheduleLearningPathProgressSync } from './progress-sync-jobs';
import { trackServerEvent, SERVER_EVENTS } from '@cio/tracking';
import { isSelfHostedTeamMemberElsewhere } from '@cio/core/services/learning-path/enroll-profile-core';
import {
  bindProfileInOrg,
  runBindingSideEffects,
  type TBindRequestContext
} from '@api/services/organization/invite-binding';

type TEnrollingUser = { id: string; email?: string | null; emailVerified?: boolean | null };

/**
 * Enrolls a student into a learning path and grants them course access for its courses.
 * A first enrollment binds the caller to their email in the organization first, as course self-enrollment does:
 * it links their pending email-only membership instead of adding a second one and, for a verified email,
 * fulfils their pending student invites. Binding, member creation, course group membership and grant records
 * share one transaction. Idempotent on repeated calls.
 */
export async function enrollInLearningPath(
  pathId: string,
  user: TEnrollingUser,
  context: TBindRequestContext = {}
): Promise<TLearningPathMember> {
  if (!user.id || !user.email) {
    throw new AppError('Authenticated user email is required', ErrorCodes.UNAUTHORIZED, 401);
  }

  const profileId = user.id;
  const normalizedEmail = user.email.toLowerCase().trim();

  const { member, path, organization, isFreshJoin, email, bindResult } = await db.transaction(
    async (transactionClient) => {
      const path = await resolveLearningPath(pathId, transactionClient);

      if (!path.isPublished) {
        throw new AppError('Learning path is not published', ErrorCodes.PATH_NOT_PUBLISHED, 400);
      }

      if (path.isPrivate) {
        throw new AppError('This learning path is private. Ask an admin to enroll you.', ErrorCodes.FORBIDDEN, 403);
      }

      if (!path.selfEnrollment) {
        throw new AppError('Self-enrollment is disabled for this learning path', ErrorCodes.FORBIDDEN, 403);
      }

      if (await pathHasPrivateCourse(path.id, transactionClient)) {
        throw new AppError(
          'This learning path includes private courses. Ask an admin to enroll you.',
          ErrorCodes.FORBIDDEN,
          403
        );
      }

      if (isPathPaid(path.cost, path.landingPage)) {
        throw new AppError('Paid learning paths require an invite or payment', ErrorCodes.VALIDATION_ERROR, 400);
      }

      // Enforce organization-level enrollment safeguards
      const organization = await getOrganizationById(path.organizationId, transactionClient);
      if (!organization) {
        throw new AppError('Organization not found', ErrorCodes.INTERNAL_ERROR, 500);
      }

      const isInternalOnly = organization.settings?.internalEnrollmentOnly ?? false;
      const orgMemberId = await getOrganizationMemberIdByOrgAndProfile(
        path.organizationId,
        profileId,
        transactionClient
      );

      if (isInternalOnly && !orgMemberId) {
        throw new AppError(
          'This organization only allows its members to enroll. Ask an admin for an invitation.',
          ErrorCodes.FORBIDDEN,
          403
        );
      }

      const existingMember = await getMemberByPathAndProfile(path.id, profileId, transactionClient);
      const isFreshJoin = !existingMember;

      const bindsMembership = isFreshJoin && !(await isSelfHostedTeamMemberElsewhere(profileId, transactionClient));
      const bindResult = bindsMembership
        ? await bindProfileInOrg(transactionClient, {
            orgId: path.organizationId,
            profileId,
            email: normalizedEmail,
            trigger: 'self-enroll',
            identityProven: user.emailVerified === true,
            roleForNewMember: ROLE.STUDENT
          })
        : null;

      const member = await enrollProfileInLearningPath(
        path,
        { profileId, roleId: ROLE.STUDENT, source: 'SELF_ENROLL' },
        transactionClient
      );

      const studentProfile = await getProfileById(profileId);
      const studentEmail = studentProfile?.email ?? null;

      return { member, path, organization, isFreshJoin, email: studentEmail, bindResult };
    }
  );

  if (bindResult) {
    await runBindingSideEffects(bindResult, {
      orgId: path.organizationId,
      profileId,
      email: normalizedEmail,
      trigger: 'self-enroll',
      context
    });
  }

  // Compliance courses track enrollment records for due dates and renewals.
  // Runs post-commit, and the helper skips
  // non-compliance courses, missing memberships, and existing records itself.
  if (isFreshJoin) {
    const pathCourseIds = await getLinkedCourseIdsInPath(path.id);
    await ensureComplianceEnrollmentRecordsForProfiles(pathCourseIds, [profileId]);
  }

  if (isFreshJoin && email) {
    const canRemoveBranding = await getOrganizationCanRemoveBranding(organization.id);

    await sendLearningPathWelcomeEmail({
      organization,
      learningPath: path,
      profileId,
      email,
      idempotencyKey: `self-enroll-learning-path-welcome:${path.id}:${profileId}`,
      canRemoveBranding
    });
  }

  if (isFreshJoin) {
    trackServerEvent({
      eventType: SERVER_EVENTS.ENROLLMENT_COMPLETED,
      orgId: path.organizationId,
      userId: profileId,
      props: { path: 'learning-path', learningPathId: path.id, source: 'self-enroll' }
    });
  }

  // Work the learner already did in these courses counts, so a path they have
  // effectively finished completes (and issues its certificate) right away.
  scheduleLearningPathProgressSync({ pathId: path.id, profileIds: [profileId] });

  return member;
}

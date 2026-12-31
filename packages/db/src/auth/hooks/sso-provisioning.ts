import * as schema from '@db/schema';

import { and, desc, eq, gt, isNull, or, sql } from 'drizzle-orm';

import { User } from 'better-auth';
import { db, type DbOrTxClient } from '@db/drizzle';
import { markUserAndProfileEmailVerified } from '@db/queries/auth';
import { getInviteBindingHandler, type TInviteBindingParams } from '@db/auth/invite-binding-handler';
import { linkPendingStudentGroupMembers } from '@db/queries/group';
import { getInviteEnrollmentHandler } from '../invite-handler';
import type { TCourseCompletionRecord } from '@db/types';
import { ROLE } from '@cio/utils/constants';
import {
  parseCohortIdsFromInviteMetadata,
  parseCourseIdsFromInviteMetadata,
  parseMigrationCourseIdsFromInviteMetadata,
  parsePathIdsFromInviteMetadata
} from '@cio/utils/functions';

const DEFAULT_STUDENT_ROLE_ID = ROLE.STUDENT;

/**
 * Links a student's email-only course memberships through the registered invite handler, which also creates their
 * compliance records, or directly when no handler is registered in this process. Returns the records created, for
 * the caller to announce once its transaction commits.
 */
async function linkStudentCourseMemberships(
  tx: DbOrTxClient,
  input: { organizationId: string; email: string; profileId: string }
): Promise<TCourseCompletionRecord[]> {
  const handler = getInviteEnrollmentHandler();

  if (!handler) {
    await linkPendingStudentGroupMembers(input, tx);

    return [];
  }

  const enrollment = await handler.enroll(tx, {
    ...input,
    courseIds: [],
    cohortIds: [],
    pathIds: [],
    roleId: ROLE.STUDENT
  });

  return enrollment.complianceRecords;
}

/** Announces compliance records created while provisioning, after their transaction has committed. */
async function announceComplianceRecords(records: TCourseCompletionRecord[]): Promise<void> {
  const handler = getInviteEnrollmentHandler();

  if (!handler || records.length === 0) return;

  await handler.announceComplianceRecords(records);
}

/**
 * Ensure a user is a member of the given organization.
 * If membership exists, no-op. For a proven email, a pending membership is linked and its invite accepted, the
 * student course memberships added by email are linked, and the compliance records created for them are announced
 * once the transaction commits. Otherwise a new membership is created with the given roleId or the org's default role.
 * @param identityProven True only when the caller has proof the user owns `email` (IdP assertion, signed token, a
 * verified email, or an org admin acting for the student); pending access is never granted without it.
 * @param options.markEmailVerified `false` leaves the account's email unverified even when identity is proven, for
 * admin activation where the person has not confirmed the address themselves.
 */
export async function ensureOrgMembership(
  userId: string,
  email: string,
  orgId: string,
  roleId: number | undefined,
  trigger: Extract<TInviteBindingParams['trigger'], 'sso' | 'token-auth' | 'admin-activation'>,
  identityProven: boolean,
  options: { markEmailVerified?: boolean } = {}
): Promise<void> {
  const shouldMarkVerified = identityProven && options.markEmailVerified !== false;
  const emailLower = email.toLowerCase();
  console.log('ensureOrgMembership', {
    userId,
    orgId,
    roleId,
    email
  });

  const bindingHandler = getInviteBindingHandler();
  if (bindingHandler) {
    const sideEffects = await db.transaction(async (tx) => {
      const result = await bindingHandler(tx, {
        orgId,
        profileId: userId,
        email: emailLower,
        trigger,
        identityProven,
        roleForNewMember: roleId
      });
      return result.sideEffects ?? [];
    });
    if (shouldMarkVerified) {
      await markUserAndProfileEmailVerified(userId).catch((error) => {
        console.error('ensureOrgMembership mark verified error:', error);
      });
    }
    for (const run of sideEffects) {
      try {
        await run();
      } catch (error) {
        console.error('ensureOrgMembership post-commit side effect error:', error);
      }
    }
    return;
  }

  const [existingByProfile] = await db
    .select()
    .from(schema.organizationmember)
    .where(and(eq(schema.organizationmember.organizationId, orgId), eq(schema.organizationmember.profileId, userId)))
    .limit(1);

  if (existingByProfile) {
    return;
  }

  /** Audience import pre-creates a row with org + email before profile exists; do not insert again. */
  const [existingByEmail] = await db
    .select()
    .from(schema.organizationmember)
    .where(and(eq(schema.organizationmember.organizationId, orgId), eq(schema.organizationmember.email, emailLower)))
    .limit(1);

  if (existingByEmail?.profileId && existingByEmail.profileId !== userId) {
    console.error('ensureOrgMembership: org member email already linked to another profile');
    return;
  }

  if (existingByEmail && !identityProven) {
    console.error('ensureOrgMembership: refusing to link a pending membership to an unverified email');
    return;
  }

  const [invite] = await db
    .select()
    .from(schema.organizationInvite)
    .where(
      and(
        eq(schema.organizationInvite.organizationId, orgId),
        eq(schema.organizationInvite.email, emailLower),
        eq(schema.organizationInvite.isRevoked, false),
        isNull(schema.organizationInvite.acceptedAt),
        or(isNull(schema.organizationInvite.expiresAt), gt(schema.organizationInvite.expiresAt, sql`NOW()`))
      )
    )
    .orderBy(desc(schema.organizationInvite.createdAt))
    .limit(1);

  if (invite && identityProven) {
    const courseIds = parseCourseIdsFromInviteMetadata(invite.metadata);
    const cohortIds = parseCohortIdsFromInviteMetadata(invite.metadata);
    const pathIds = parsePathIdsFromInviteMetadata(invite.metadata);
    const hasResources = courseIds.length > 0 || cohortIds.length > 0 || pathIds.length > 0;
    const handler = getInviteEnrollmentHandler();

    // Fail safe: accepting without enrolling would consume the invite and
    // silently drop its access. Leave it pending until a handler is registered.
    if (hasResources && !handler) {
      console.error('ensureOrgMembership: no invite enrollment handler registered; leaving invite pending', {
        inviteId: invite.id,
        orgId
      });
      return;
    }

    const inviteComplianceRecords = await db.transaction(async (tx) => {
      // A new STUDENT row takes a seat; an audience-imported row already holds one.
      if (!existingByEmail && invite.roleId === ROLE.STUDENT && handler) {
        const seatCandidates = [{ profileId: userId, email: emailLower }];
        await handler.assertStudentCapacity(orgId, seatCandidates, tx);
      }

      if (existingByEmail) {
        await tx
          .update(schema.organizationmember)
          .set({
            profileId: userId,
            email: emailLower,
            roleId: invite.roleId,
            verified: true
          })
          .where(eq(schema.organizationmember.id, existingByEmail.id));
      } else {
        await tx.insert(schema.organizationmember).values({
          organizationId: orgId,
          profileId: userId,
          email: emailLower,
          roleId: invite.roleId,
          verified: true
        });
      }

      await tx
        .update(schema.organizationInvite)
        .set({
          acceptedAt: new Date().toISOString(),
          acceptedByProfileId: userId,
          updatedAt: new Date().toISOString()
        })
        .where(eq(schema.organizationInvite.id, invite.id));

      if (shouldMarkVerified) {
        await markUserAndProfileEmailVerified(userId, tx);
      }

      if (handler && (hasResources || invite.roleId === ROLE.STUDENT)) {
        const enrollment = await handler.enroll(tx, {
          courseIds,
          cohortIds,
          pathIds,
          organizationId: orgId,
          profileId: userId,
          email: emailLower,
          roleId: invite.roleId,
          grantedByProfileId: invite.createdByProfileId,
          migrationCourseIds: parseMigrationCourseIdsFromInviteMetadata(invite.metadata)
        });

        return enrollment.complianceRecords;
      }

      if (invite.roleId === ROLE.STUDENT) {
        await linkPendingStudentGroupMembers({ organizationId: orgId, email: emailLower, profileId: userId }, tx);
      }

      return [];
    });

    await announceComplianceRecords(inviteComplianceRecords);

    console.debug('User joined org via invite:', orgId);
    return;
  }

  if (existingByEmail) {
    const [policy] = await db
      .select()
      .from(schema.organizationAuthPolicy)
      .where(eq(schema.organizationAuthPolicy.organizationId, orgId))
      .limit(1);

    const defaultRoleId = policy?.defaultRoleId ?? DEFAULT_STUDENT_ROLE_ID;
    const finalRoleId = roleId ?? defaultRoleId;

    const claimComplianceRecords = await db.transaction(async (tx) => {
      await tx
        .update(schema.organizationmember)
        .set({
          profileId: userId,
          verified: true,
          roleId: finalRoleId
        })
        .where(eq(schema.organizationmember.id, existingByEmail.id));

      if (finalRoleId !== ROLE.STUDENT) return [];

      return linkStudentCourseMemberships(tx, { organizationId: orgId, email: emailLower, profileId: userId });
    });

    await announceComplianceRecords(claimComplianceRecords);

    console.debug('User linked to existing org membership row:', orgId);
    return;
  }

  const [policy] = await db
    .select()
    .from(schema.organizationAuthPolicy)
    .where(eq(schema.organizationAuthPolicy.organizationId, orgId))
    .limit(1);

  const defaultRoleId = policy?.defaultRoleId ?? DEFAULT_STUDENT_ROLE_ID;
  const finalRoleId = roleId ?? defaultRoleId;

  await db.insert(schema.organizationmember).values({
    organizationId: orgId,
    profileId: userId,
    email: emailLower,
    roleId: finalRoleId,
    verified: true
  });

  console.debug('User auto-joined org:', orgId);
}

/**
 * The SSO provider that authenticated a sign-up, read from the better-auth endpoint context of an SSO callback
 * (`/sso/callback/:providerId`, `/sso/saml2/sp/acs/:providerId`); null for any other sign-up path.
 */
export function getSsoProviderIdFromContext(
  context: { path?: string; params?: Record<string, unknown> | null } | null | undefined
): string | null {
  if (!context?.path?.startsWith('/sso/')) return null;

  const providerId = context.params?.providerId;
  return typeof providerId === 'string' && providerId ? providerId : null;
}

/**
 * Handle JIT provisioning for users whose email domain has an active organization SSO config. The email counts as
 * proven when it is verified or when the sign-up came through that organization's own SSO provider; a password
 * sign-up on the same domain with an unverified email creates no organization membership. The person joins later
 * through an emailed invitation link or, once verified, through the invite accept paths.
 */
export const ssoProvisioningHook = async (
  user: User,
  proof: { emailVerified: boolean; ssoProviderId: string | null }
) => {
  console.log('[auth] ssoProvisioningHook: running', { userId: user.id });
  if (!user.email) {
    console.debug('No email for user, skipping SSO provisioning');
    return;
  }

  const emailDomain = user.email.toLowerCase().split('@')[1];
  if (!emailDomain) {
    console.debug('Invalid email format, skipping SSO provisioning');
    return;
  }

  const [ssoConfig] = await db
    .select({
      config: schema.organizationSsoConfig,
      policy: schema.organizationAuthPolicy
    })
    .from(schema.organizationSsoConfig)
    .leftJoin(
      schema.organizationAuthPolicy,
      eq(schema.organizationSsoConfig.organizationId, schema.organizationAuthPolicy.organizationId)
    )
    .where(and(eq(schema.organizationSsoConfig.domain, emailDomain), eq(schema.organizationSsoConfig.isActive, true)))
    .limit(1);

  if (!ssoConfig?.config) {
    console.debug('No active SSO config for domain:', emailDomain);
    return;
  }

  const orgId = ssoConfig.config.organizationId;
  const signedInWithOrgProvider = proof.ssoProviderId === ssoConfig.config.betterAuthProviderId;
  const identityProven = proof.emailVerified || signedInWithOrgProvider;
  if (!identityProven) {
    console.debug('Skipping SSO provisioning for unproven identity:', user.id);
    return;
  }
  await ensureOrgMembership(user.id, user.email, orgId, undefined, 'sso', identityProven);
};

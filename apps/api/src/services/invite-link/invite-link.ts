import { AppError, ErrorCodes } from '@api/utils/errors';
import {
  createInviteLink,
  getInviteLinkByTarget,
  getInviteLinkByTokenHash,
  incrementInviteLinkJoinCount,
  lockInviteLinkByTarget,
  lockInviteLinkForAccept,
  rotateInviteLinkToken,
  setInviteLinkRevoked,
  toInviteLinkColumns,
  type TInviteLinkTarget
} from '@cio/db/queries/invite-link';
import { getOrganizationMemberIdByOrgAndProfile } from '@cio/db/queries/organization';

import { ROLE } from '@cio/utils/constants';
import type { TOrganizationmember } from '@cio/db/types';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { generateInviteToken, hashInviteToken } from '@api/utils/invite-token';
import { getAppBaseUrl } from '@cio/core/config/dashboard-url';
import {
  bindProfileInOrg,
  buildFulfilledSummary,
  runBindingSideEffects
} from '@api/services/organization/invite-binding';
import { getProfileById } from '@cio/db/queries/auth';
import { getInviteLinkHandler, type InviteLinkPreview } from './handlers';
import type { TInviteLinkResourceType } from '@cio/utils/validation/invite-link';

interface TInviteRequestContext {
  ipAddress?: string | null;
  userAgent?: string | null;
}

interface TAuthUser {
  id: string;
  email?: string | null;
}

export type InviteLinkResponse = {
  id: string;
  token: string;
  inviteLink: string;
  isRevoked: boolean;
  joinCount: number;
  lastUsedAt: string | null;
};

/** One join URL for every resource type; the token identifies the resource. */
export function buildInviteLinkUrl(token: string): string {
  return `${getAppBaseUrl()}/invite/r/${encodeURIComponent(token)}`;
}

function toInviteLinkResponse(invite: {
  id: string;
  token: string;
  isRevoked: boolean;
  joinCount: number;
  lastUsedAt: string | null;
}): InviteLinkResponse {
  return {
    id: invite.id,
    token: invite.token,
    inviteLink: buildInviteLinkUrl(invite.token),
    isRevoked: invite.isRevoked,
    joinCount: invite.joinCount,
    lastUsedAt: invite.lastUsedAt
  };
}

/**
 * Returns the resource's share link, creating it on first request. Idempotent.
 * Callers must authorize `target` themselves — the resource routers do this with
 * their existing team-member middleware.
 */
export async function getOrCreateInviteLink(input: {
  organizationId: string;
  target: TInviteLinkTarget;
  createdByProfileId: string;
  roleId?: number;
}): Promise<InviteLinkResponse> {
  const roleId = input.roleId ?? ROLE.STUDENT;

  const existing = await getInviteLinkByTarget(input.target, roleId);
  if (existing) {
    return toInviteLinkResponse(existing);
  }

  const token = generateInviteToken();
  const tokenHash = hashInviteToken(token);
  const resourceColumns = toInviteLinkColumns(input.target);

  const created = await createInviteLink({
    organizationId: input.organizationId,
    resourceType: input.target.resourceType,
    ...resourceColumns,
    roleId,
    token,
    tokenHash,
    createdByProfileId: input.createdByProfileId,
    isRevoked: false
  });

  return toInviteLinkResponse(created);
}

/** Returns the resource's share link without creating one. */
export async function fetchInviteLink(
  target: TInviteLinkTarget,
  roleId: number = ROLE.STUDENT
): Promise<InviteLinkResponse | null> {
  const existing = await getInviteLinkByTarget(target, roleId);

  if (!existing) return null;

  return toInviteLinkResponse(existing);
}

/** Disables or re-enables the resource's share link without destroying it. */
export async function toggleInviteLink(input: {
  target: TInviteLinkTarget;
  isRevoked: boolean;
  profileId: string;
  roleId?: number;
}): Promise<InviteLinkResponse> {
  const roleId = input.roleId ?? ROLE.STUDENT;
  const updated = await setInviteLinkRevoked(input.target, roleId, input.isRevoked, input.profileId);

  if (!updated) {
    throw new AppError('Invite link not found', ErrorCodes.NOT_FOUND, 404);
  }

  return toInviteLinkResponse(updated);
}

// ─── Resource-scoped entry points ────────────────────────────────────────────

export async function getOrCreateInviteLinkForResource(
  resourceType: TInviteLinkResourceType,
  resourceId: string,
  createdByProfileId: string
): Promise<InviteLinkResponse> {
  const handler = getInviteLinkHandler(resourceType);
  const organizationId = await handler.resolveOrganizationId(resourceId);

  // Checked before the existing-link lookup, so an old link is not handed out again either.
  await handler.assertCanEnableLink?.(resourceId);

  return getOrCreateInviteLink({
    organizationId,
    target: { resourceType, resourceId },
    createdByProfileId
  });
}

export async function fetchInviteLinkForResource(
  resourceType: TInviteLinkResourceType,
  resourceId: string
): Promise<InviteLinkResponse | null> {
  // Resolves first so a bad resource id 404s instead of returning null.
  await getInviteLinkHandler(resourceType).resolveOrganizationId(resourceId);

  return fetchInviteLink({ resourceType, resourceId });
}

export async function toggleInviteLinkForResource(
  resourceType: TInviteLinkResourceType,
  resourceId: string,
  isRevoked: boolean,
  profileId: string
): Promise<InviteLinkResponse> {
  const handler = getInviteLinkHandler(resourceType);
  await handler.resolveOrganizationId(resourceId);

  // Disabling is always allowed, so an admin can still shut an old link.
  if (!isRevoked) {
    await handler.assertCanEnableLink?.(resourceId);
  }

  if (!isRevoked && handler.rotatesTokenOnEnable) {
    return db.transaction(async (tx) => {
      const locked = await lockInviteLinkByTarget(tx, { resourceType, resourceId }, ROLE.STUDENT);

      if (locked && !locked.isRevoked) return toInviteLinkResponse(locked);

      return rotateInviteLink({ resourceType, resourceId }, ROLE.STUDENT, tx);
    });
  }

  return toggleInviteLink({ target: { resourceType, resourceId }, isRevoked, profileId });
}

/** Re-enables a share link under a new token. */
async function rotateInviteLink(
  target: TInviteLinkTarget,
  roleId: number = ROLE.STUDENT,
  dbClient: DbOrTxClient = db
): Promise<InviteLinkResponse> {
  const token = generateInviteToken();
  const rotated = await rotateInviteLinkToken(target, roleId, { token, tokenHash: hashInviteToken(token) }, dbClient);

  if (!rotated) {
    throw new AppError('Invite link not found', ErrorCodes.NOT_FOUND, 404);
  }

  return toInviteLinkResponse(rotated);
}

export type InviteLinkPreviewResponse = {
  invite: { id: string; isRevoked: boolean };
  resource: InviteLinkPreview;
  organization: { id: string; name: string; siteName: string; theme: string | null; avatarUrl: string | null };
};

/** Server-only preview for the join page. Never returns the raw token. */
export async function previewInviteLink(token: string): Promise<InviteLinkPreviewResponse> {
  const tokenHash = hashInviteToken(token);
  const context = await getInviteLinkByTokenHash(db, tokenHash);

  if (!context) {
    throw new AppError('Invalid invite link', ErrorCodes.NOT_FOUND, 404);
  }

  const handler = getInviteLinkHandler(context.invite.resourceType);

  const { id, name, siteName, theme, avatarUrl } = context.organization;

  return {
    invite: { id: context.invite.id, isRevoked: context.invite.isRevoked },
    resource: handler.preview(context),
    // Picked explicitly so the query's custom-domain fields don't reach the browser.
    organization: { id, name, siteName, theme, avatarUrl }
  };
}

/**
 * Joins the authenticated user to the link's resource. The link is never consumed
 * and joining is idempotent. Org membership, the resource re-check, and the
 * enrollment write all commit in one transaction; only best-effort side effects
 * (compliance backfill, cache invalidation, email) run after it commits.
 */
export async function acceptInviteLink(token: string, user: TAuthUser, context: TInviteRequestContext = {}) {
  if (!user.id || !user.email) {
    throw new AppError('Authenticated user email is required', ErrorCodes.UNAUTHORIZED, 401);
  }

  const normalizedEmail = user.email.toLowerCase().trim();
  const tokenHash = hashInviteToken(token);

  const inviteContext = await getInviteLinkByTokenHash(db, tokenHash);

  if (!inviteContext) {
    throw new AppError('Invalid invite link', ErrorCodes.NOT_FOUND, 404);
  }

  // Fast-fail before opening a transaction; re-checked under lock below.
  if (inviteContext.invite.isRevoked) {
    throw new AppError('This invite link has been disabled', ErrorCodes.UNAUTHORIZED, 403);
  }

  const handler = getInviteLinkHandler(inviteContext.invite.resourceType);
  const preview = handler.preview(inviteContext);

  if (!preview.isResourceOpen) {
    throw new AppError('This invite is no longer accepting new members', ErrorCodes.VALIDATION_ERROR, 403);
  }

  const organizationId = inviteContext.organization.id;
  const inviteId = inviteContext.invite.id;

  const profile = await getProfileById(user.id);
  const identityProven = profile?.isEmailVerified === true;

  const { wasAlreadyOrgMember, enrollResult, bindResult } = await db.transaction(async (tx) => {
    // Re-read under lock: without this a revoke landing mid-request still grants access.
    const locked = await lockInviteLinkForAccept(tx, inviteId, tokenHash);

    if (!locked) {
      throw new AppError('Invalid invite link', ErrorCodes.NOT_FOUND, 404);
    }

    if (locked.isRevoked) {
      throw new AppError('This invite link has been disabled', ErrorCodes.UNAUTHORIZED, 403);
    }

    const alreadyMemberId = await getOrganizationMemberIdByOrgAndProfile(organizationId, user.id, tx);

    const bindResult = await bindProfileInOrg(tx, {
      orgId: organizationId,
      profileId: user.id,
      email: normalizedEmail,
      trigger: 'invite-link',
      identityProven,
      roleForNewMember: inviteContext.invite.roleId
    });

    const enrollResult = await handler.enrollMembership(tx, inviteContext, user.id, normalizedEmail, identityProven);

    await incrementInviteLinkJoinCount(tx, inviteId);

    return { wasAlreadyOrgMember: Boolean(alreadyMemberId), enrollResult, bindResult };
  });

  await runBindingSideEffects(bindResult, {
    orgId: organizationId,
    profileId: user.id,
    email: normalizedEmail,
    trigger: 'invite-link',
    context
  });

  // Membership already committed at this point, so a failure here must never
  // surface as an accept failure — that would tell an already-joined user the
  // join failed, inviting a retry that double-counts joinCount for no reason.
  try {
    await handler.afterCommit(inviteContext, user.id, normalizedEmail, enrollResult);
  } catch (error) {
    console.error(
      'acceptInviteLink afterCommit error',
      {
        inviteId,
        resourceType: inviteContext.invite.resourceType,
        profileId: user.id
      },
      error
    );
  }

  console.info('acceptInviteLink joined', {
    inviteId,
    resourceType: inviteContext.invite.resourceType,
    profileId: user.id,
    wasAlreadyOrgMember,
    userAgent: context.userAgent ?? null
  });

  const fulfilled = await buildFulfilledSummary(organizationId, bindResult);

  return {
    resourceType: preview.resourceType,
    resourceName: preview.resourceName,
    organizationId,
    redirectTo: handler.redirectTo(inviteContext),
    fulfilled
  };
}

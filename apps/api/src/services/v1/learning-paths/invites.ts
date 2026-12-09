import type {
  TPublicApiLearningPathParam,
  TPublicApiSetLearningPathInviteLinkRevoked
} from '@cio/utils/validation/public-api';

import {
  fetchInviteLinkForResource,
  getOrCreateInviteLinkForResource,
  toggleInviteLinkForResource
} from '@api/services/invite-link';
import { assertCanManageLearningPath } from '@api/services/learning-path/learning-path';
import type { TLearningPath } from '@cio/db/types';

import { assertLearningPathBelongsToOrganization, requireV1Actor, resolveV1OrgRoles } from './learning-path';

async function resolveManagedPath(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam
): Promise<{ path: TLearningPath; actorId: string }> {
  const resolvedActorId = requireV1Actor(actorId);
  const orgRoles = await resolveV1OrgRoles(orgId, resolvedActorId);
  const path = await assertLearningPathBelongsToOrganization(orgId, params.pathId);
  await assertCanManageLearningPath(path, resolvedActorId, orgRoles);

  return { path, actorId: resolvedActorId };
}

/** The path's student join link, or null if none was created; path tutors and org admins only. */
export async function getPublicApiLearningPathInviteLinkService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam
) {
  const { path } = await resolveManagedPath(orgId, actorId, params);

  return fetchInviteLinkForResource('LEARNING_PATH', path.id);
}

/** Returns the path's student join link, creating it on the first call; path tutors and org admins only. */
export async function createPublicApiLearningPathInviteLinkService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam
) {
  const managed = await resolveManagedPath(orgId, actorId, params);

  return getOrCreateInviteLinkForResource('LEARNING_PATH', managed.path.id, managed.actorId);
}

/**
 * Disables the path's join link, or enables it under a new token. 404s if no link exists;
 * path tutors and org admins only.
 */
export async function setPublicApiLearningPathInviteLinkRevokedService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam,
  payload: TPublicApiSetLearningPathInviteLinkRevoked
) {
  const managed = await resolveManagedPath(orgId, actorId, params);

  return toggleInviteLinkForResource('LEARNING_PATH', managed.path.id, payload.isRevoked, managed.actorId);
}

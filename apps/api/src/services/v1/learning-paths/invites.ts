import type {
  TPublicApiLearningPathParam,
  TPublicApiSetLearningPathInviteLinkRevoked
} from '@cio/utils/validation/public-api';

import {
  fetchInviteLinkForResource,
  getOrCreateInviteLinkForResource,
  toggleInviteLinkForResource
} from '@api/services/invite-link';

import { resolveManagedLearningPath } from './members';

/** The path's student join link, or null if none was created yet; tutors and admins only. */
export async function getPublicApiLearningPathInviteLinkService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam
) {
  const { path } = await resolveManagedLearningPath(orgId, actorId, params.pathId);

  return fetchInviteLinkForResource('LEARNING_PATH', path.id);
}

/** The path's student join link, created on the first call; tutors and admins only. */
export async function createPublicApiLearningPathInviteLinkService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);

  return getOrCreateInviteLinkForResource('LEARNING_PATH', managed.path.id, managed.actorId);
}

/** Disables or re-enables the path's student join link; tutors and admins only. */
export async function setPublicApiLearningPathInviteLinkRevokedService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam,
  payload: TPublicApiSetLearningPathInviteLinkRevoked
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);

  return toggleInviteLinkForResource('LEARNING_PATH', managed.path.id, payload.isRevoked, managed.actorId);
}

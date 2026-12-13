import type { TPublicApiCreateAcademy } from '@cio/utils/validation/public-api';

import {
  createWorkspaceForAccount,
  deleteWorkspaceFromAccount,
  getWorkspaceLimits,
  listAccountWorkspaces,
  type AccountWorkspace
} from '@api/services/account/workspaces';
import { assertOrgAdmin } from '@api/services/v1/shared';

function toAcademyResponse(workspace: AccountWorkspace) {
  return {
    id: workspace.id,
    name: workspace.name,
    siteName: workspace.siteName ?? null,
    avatarUrl: workspace.avatarUrl ?? null,
    studentLockAt: workspace.studentLockAt ?? null,
    isPrimary: workspace.isPrimary
  };
}

/**
 * Mirrors the dashboard's Add organization list (`orgAdminMiddleware` on the primary workspace): the key's
 * organization must be the account's primary and the actor an admin of it.
 */
export async function listAcademiesService(orgId: string, actorId: string | null) {
  await assertOrgAdmin(orgId, actorId);

  const [workspaces, limits] = await Promise.all([listAccountWorkspaces(orgId), getWorkspaceLimits(orgId)]);
  const { planName: _planName, allowance, ...academyLimits } = limits;
  const publicAllowance = Number.isFinite(allowance) ? allowance : null;

  return {
    academies: workspaces.map(toAcademyResponse),
    limits: { ...academyLimits, allowance: publicAllowance }
  };
}

export async function createAcademyService(orgId: string, actorId: string | null, payload: TPublicApiCreateAcademy) {
  await assertOrgAdmin(orgId, actorId);

  const created = await createWorkspaceForAccount(orgId, actorId!, payload);

  return toAcademyResponse(created);
}

export async function deleteAcademyService(orgId: string, actorId: string | null, academyId: string) {
  await assertOrgAdmin(orgId, actorId);

  await deleteWorkspaceFromAccount(orgId, academyId);

  return { id: academyId };
}

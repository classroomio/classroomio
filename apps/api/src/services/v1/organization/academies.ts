import type { TPublicApiCreateAcademy } from '@cio/utils/validation/public-api';

import {
  createOrganizationForAccount,
  deleteOrganizationFromAccount,
  getAccountOrganizationLimits,
  listAccountOrganizations,
  type AccountOrganization
} from '@api/services/account/organizations';
import { assertOrgAdmin } from '@api/services/v1/shared';

function toAcademyResponse(organization: AccountOrganization) {
  return {
    id: organization.id,
    name: organization.name,
    siteName: organization.siteName ?? null,
    avatarUrl: organization.avatarUrl ?? null,
    studentLockAt: organization.studentLockAt ?? null,
    isPrimary: organization.isPrimary
  };
}

/**
 * Mirrors the dashboard's Add organization list (`orgAdminMiddleware` on the primary organization): the key's
 * organization must be the account's primary and the actor an admin of it.
 */
export async function listAcademiesService(orgId: string, actorId: string | null) {
  await assertOrgAdmin(orgId, actorId);

  const [organizations, limits] = await Promise.all([
    listAccountOrganizations(orgId),
    getAccountOrganizationLimits(orgId)
  ]);
  const { planName: _planName, allowance, ...academyLimits } = limits;
  const publicAllowance = Number.isFinite(allowance) ? allowance : null;

  return {
    academies: organizations.map(toAcademyResponse),
    limits: { ...academyLimits, allowance: publicAllowance }
  };
}

export async function createAcademyService(orgId: string, actorId: string | null, payload: TPublicApiCreateAcademy) {
  await assertOrgAdmin(orgId, actorId);

  const created = await createOrganizationForAccount(orgId, actorId!, payload);

  return toAcademyResponse(created);
}

export async function deleteAcademyService(orgId: string, actorId: string | null, academyId: string) {
  await assertOrgAdmin(orgId, actorId);

  await deleteOrganizationFromAccount(orgId, academyId);

  return { id: academyId };
}

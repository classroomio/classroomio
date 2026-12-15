import { AppError, ErrorCodes } from '@api/utils/errors';
import {
  countOrganizationsForAccount,
  createSecondaryOrganization,
  deleteSecondaryOrganization,
  getAccountPrimary,
  getActivePlanForPrimary,
  listOrganizationsForAccount
} from '@cio/db/queries/account';
import { getEffectiveOrgLimits } from '@cio/core/services/organization/effective-limits';
import { getLimitReachedAction } from '@cio/utils/plans';

import { ROLE } from '@cio/utils/constants';
import type { TOrganization } from '@cio/db/types';
import { checkSiteNameExists, lockOrganizationForUpdate } from '@cio/db/queries/organization';
import { db } from '@cio/db/drizzle';
import { captureOrganizationCreated } from '@api/services/product-events';
import { capturePlanLimitReached } from '@cio/core/services/posthog';

export type AccountOrganization = TOrganization & {
  isPrimary: boolean;
};

async function resolvePrimaryOrThrow(activeOrgId: string): Promise<TOrganization> {
  const primary = await getAccountPrimary(activeOrgId);
  if (!primary) {
    throw new AppError('Active organization not found', ErrorCodes.ORGANIZATION_NOT_FOUND, 404);
  }

  if (primary.id !== activeOrgId) {
    throw new AppError(
      'Account organization operations must be performed from the primary organization',
      ErrorCodes.NOT_PRIMARY_ORGANIZATION,
      403
    );
  }

  return primary;
}

export async function listAccountOrganizations(activeOrgId: string): Promise<AccountOrganization[]> {
  const primary = await resolvePrimaryOrThrow(activeOrgId);
  const rows = await listOrganizationsForAccount(primary.id);

  return rows.map((row) => ({
    ...row,
    isPrimary: row.parentOrganizationId === null
  }));
}

type CreateOrganizationOutcome =
  | { kind: 'created'; created: TOrganization; planName: string | null }
  | { kind: 'limit_reached'; planName: string | null; allowance: number; current: number };

/**
 * Creates a secondary academy for the account if its plan allows one more. Locks the primary org while it counts,
 * so two concurrent requests cannot both pass the academy limit.
 */
export async function createOrganizationForAccount(
  activeOrgId: string,
  ownerProfileId: string,
  input: { name: string; siteName: string }
): Promise<AccountOrganization> {
  const primary = await resolvePrimaryOrThrow(activeOrgId);

  let outcome: CreateOrganizationOutcome;

  try {
    outcome = await db.transaction(async (tx): Promise<CreateOrganizationOutcome> => {
      await lockOrganizationForUpdate(primary.id, tx);

      const planName = await getActivePlanForPrimary(primary.id, tx);
      const effective = await getEffectiveOrgLimits(primary.id, tx);
      const allowance = effective.limits.academies.limit;

      if (allowance <= 1) {
        throw new AppError('Additional organizations require an upgraded plan', ErrorCodes.PLAN_UPGRADE_REQUIRED, 402);
      }

      const current = await countOrganizationsForAccount(primary.id, tx);

      if (current >= allowance) {
        return { kind: 'limit_reached', planName, allowance, current };
      }

      const exists = await checkSiteNameExists(input.siteName);
      if (exists) {
        throw new AppError(`Site name '${input.siteName}' already exists`, ErrorCodes.SITENAME_EXISTS, 409);
      }

      const created = await createSecondaryOrganization(
        {
          parentOrganizationId: primary.id,
          name: input.name,
          siteName: input.siteName,
          ownerProfileId,
          ownerRoleId: ROLE.ADMIN
        },
        tx
      );

      return { kind: 'created', created, planName };
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error && typeof error === 'object' && 'code' in error && (error as { code: unknown }).code === '23505') {
      throw new AppError(`Site name '${input.siteName}' already exists`, ErrorCodes.SITENAME_EXISTS, 409);
    }
    throw new AppError(error instanceof Error ? error : new Error('Unknown error'), ErrorCodes.ORG_CREATE_FAILED, 500);
  }

  if (outcome.kind === 'limit_reached') {
    capturePlanLimitReached({
      orgId: primary.id,
      profileId: ownerProfileId,
      limitType: 'workspaces',
      plan: outcome.planName,
      limit: outcome.allowance,
      current: outcome.current,
      blocked: true
    });

    throw new AppError(
      `Organization limit reached (${outcome.allowance} per account)`,
      ErrorCodes.ORGANIZATION_LIMIT_REACHED,
      409
    );
  }

  captureOrganizationCreated(ownerProfileId, outcome.created, 'workspace', outcome.planName ?? undefined);

  return { ...outcome.created, isPrimary: false };
}

export async function deleteOrganizationFromAccount(activeOrgId: string, targetOrganizationId: string): Promise<void> {
  const primary = await resolvePrimaryOrThrow(activeOrgId);

  const organizations = await listOrganizationsForAccount(primary.id);
  const target = organizations.find((row) => row.id === targetOrganizationId);
  if (!target) {
    throw new AppError('Organization not found in account', ErrorCodes.ORGANIZATION_NOT_FOUND, 404);
  }

  if (!target.parentOrganizationId) {
    throw new AppError('Cannot delete the primary organization', ErrorCodes.ORGANIZATION_IS_PRIMARY, 400);
  }

  const result = await deleteSecondaryOrganization(targetOrganizationId);
  if (!result.deleted) {
    if (result.reason === 'IS_PRIMARY') {
      throw new AppError('Cannot delete the primary organization', ErrorCodes.ORGANIZATION_IS_PRIMARY, 400);
    }
    if (result.reason === 'HAS_COURSES') {
      throw new AppError(
        'Delete every course in this organization before deleting the organization',
        ErrorCodes.ORGANIZATION_HAS_COURSES,
        409
      );
    }
    throw new AppError('Organization not found', ErrorCodes.ORGANIZATION_NOT_FOUND, 404);
  }
}

export async function getAccountOrganizationLimits(activeOrgId: string) {
  const primary = await resolvePrimaryOrThrow(activeOrgId);
  const planName = await getActivePlanForPrimary(primary.id);
  const used = await countOrganizationsForAccount(primary.id);
  const effective = await getEffectiveOrgLimits(primary.id);
  const allowance = effective.limits.academies.limit;

  return {
    planName,
    canCreate: allowance > 1 && used < allowance,
    used,
    allowance,
    requiresUpgrade: allowance <= 1,
    limitReachedAction: getLimitReachedAction('academies', planName)
  };
}

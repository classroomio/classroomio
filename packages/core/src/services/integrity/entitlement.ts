import { AppError, ErrorCodes } from '@cio/utils/errors';
import { LICENSE_FEATURE } from '@cio/utils/license';
import { canUseIntegrity } from '@cio/utils/plans';
import { getActiveOrganizationPlan } from '@cio/db/queries/organization';

import { isFeatureLicensed } from '../license';
import { isIntegrityEngineConfigured } from './engine-client';

export type TIntegrityEntitlement = {
  entitled: boolean;
  engineConfigured: boolean;
};

/**
 * Whether the organization may use Originality: an active Enterprise plan (inherited by secondary
 * workspaces) and, on a self-hosted instance, the `plagiarism` license feature.
 */
export async function getIntegrityEntitlement(orgId: string): Promise<TIntegrityEntitlement> {
  const plan = await getActiveOrganizationPlan(orgId);
  const planAllows = canUseIntegrity(plan?.planName ?? null);
  const licensed = planAllows ? await isFeatureLicensed(LICENSE_FEATURE.PLAGIARISM) : false;

  return { entitled: planAllows && licensed, engineConfigured: isIntegrityEngineConfigured() };
}

/**
 * Throws `UPGRADE_REQUIRED` (403) unless the organization may use Originality. Every write path calls this.
 */
export async function assertIntegrityEntitled(orgId: string): Promise<TIntegrityEntitlement> {
  const entitlement = await getIntegrityEntitlement(orgId);

  if (!entitlement.entitled) {
    throw new AppError('Originality requires the Enterprise plan', ErrorCodes.UPGRADE_REQUIRED, 403);
  }

  return entitlement;
}

import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { getActiveOrganizationPlan } from '@cio/db/queries/organization';
import { PLAN_FEATURE, hasPlanFeature } from '@cio/utils/plans';

import { env } from '../../config/env';

/**
 * Whether the org's plan includes certificates (every paid plan; not Free).
 * Self-hosted deployments always have certificates enabled. Inside a transaction, pass its client so
 * the plan lookup does not wait for a second pooled connection.
 */
export async function orgHasCertificatesEnabled(orgId: string, dbClient: DbOrTxClient = db): Promise<boolean> {
  if (env.PUBLIC_IS_SELFHOSTED === 'true') {
    return true;
  }

  const activePlan = await getActiveOrganizationPlan(orgId, dbClient);

  return hasPlanFeature(activePlan?.planName, PLAN_FEATURE.CERTIFICATES);
}

/**
 * Whether the org's plan includes learning paths (Early Adopter, Growth and above; not Free or Starter).
 * Self-hosted deployments always have learning paths enabled.
 */
export async function orgHasLearningPathsEnabled(orgId: string): Promise<boolean> {
  if (env.PUBLIC_IS_SELFHOSTED === 'true') {
    return true;
  }

  const activePlan = await getActiveOrganizationPlan(orgId);

  return hasPlanFeature(activePlan?.planName, PLAN_FEATURE.LEARNING_PATHS);
}

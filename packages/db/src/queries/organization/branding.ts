import { PLAN_FEATURE, hasPlanFeature } from '@cio/utils/plans';
import { db, type DbOrTxClient } from '@db/drizzle';

import { getActiveOrganizationPlan } from './organization';

/**
 * Whether the org may hide ClassroomIO branding (e.g. the "Powered by ClassroomIO" email footer).
 * Uses the org's active plan, falling back to its parent's plan; self-hosted deployments always may.
 * Never throws: a failed plan lookup keeps the branding so the email still sends.
 */
export async function getOrganizationCanRemoveBranding(orgId: string, dbClient: DbOrTxClient = db): Promise<boolean> {
  if (process.env.PUBLIC_IS_SELFHOSTED === 'true') {
    return true;
  }

  try {
    const activePlan = await getActiveOrganizationPlan(orgId, dbClient);

    return hasPlanFeature(activePlan?.planName, PLAN_FEATURE.REMOVE_BRANDING);
  } catch (error) {
    console.error('getOrganizationCanRemoveBranding error:', error);

    return false;
  }
}

/**
 * Returns a lookup that resolves `getOrganizationCanRemoveBranding` once per org, for jobs that email
 * several organizations in one run.
 */
export function createOrganizationCanRemoveBrandingResolver(
  dbClient: DbOrTxClient = db
): (orgId: string) => Promise<boolean> {
  const resolved = new Map<string, Promise<boolean>>();

  return (orgId: string) => {
    const cached = resolved.get(orgId);
    if (cached) {
      return cached;
    }

    const lookup = getOrganizationCanRemoveBranding(orgId, dbClient);
    resolved.set(orgId, lookup);

    return lookup;
  };
}

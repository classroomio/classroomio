import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { getActiveOrganizationPlan } from '@cio/db/queries/organization';
import { PLAN } from '@cio/utils/plans';

import { env } from '../../config/env';

/**
 * Free-plan orgs do not get certificates.
 * Self-hosted deployments always have certificates enabled. Inside a transaction, pass its client so
 * the plan lookup does not wait for a second pooled connection.
 */
export async function orgHasCertificatesEnabled(orgId: string, dbClient: DbOrTxClient = db): Promise<boolean> {
  if (env.PUBLIC_IS_SELFHOSTED === 'true') {
    return true;
  }

  const activePlan = await getActiveOrganizationPlan(orgId, dbClient);

  return Boolean(activePlan && activePlan.planName !== PLAN.BASIC);
}

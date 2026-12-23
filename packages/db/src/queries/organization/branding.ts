import { buildEmailBranding, type EmailBranding } from '@cio/email';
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

/**
 * Builds the email branding for an organization, including whether it may hide ClassroomIO branding.
 * Returns undefined when no organization is given.
 */
export async function buildOrgEmailBranding(
  org: { id: string; name?: string | null; avatarUrl?: string | null; theme?: string | null } | null | undefined,
  dbClient: DbOrTxClient = db
): Promise<EmailBranding> {
  if (!org) {
    return undefined;
  }

  const canRemoveBranding = await getOrganizationCanRemoveBranding(org.id, dbClient);

  return buildEmailBranding({
    name: org.name,
    avatarUrl: org.avatarUrl,
    theme: org.theme,
    canRemoveBranding
  });
}

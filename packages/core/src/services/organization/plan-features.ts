import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { getActiveOrganizationPlan } from '@cio/db/queries/organization';
import { PLAN_FEATURE, hasPlanFeature, type PlanFeature } from '@cio/utils/plans';
import { AppError, ErrorCodes } from '@cio/utils/errors';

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

/**
 * Whether the org's plan includes `feature`. Self-hosted deployments are not plan-gated here.
 */
export async function orgHasPlanFeature(
  orgId: string,
  feature: PlanFeature,
  dbClient: DbOrTxClient = db
): Promise<boolean> {
  if (env.PUBLIC_IS_SELFHOSTED === 'true') {
    return true;
  }

  const activePlan = await getActiveOrganizationPlan(orgId, dbClient);

  return hasPlanFeature(activePlan?.planName, feature);
}

/**
 * Throws 403 UPGRADE_REQUIRED with `field` set to the feature key when the org's plan lacks `feature`.
 */
export async function assertOrgPlanFeature(
  orgId: string,
  feature: PlanFeature,
  message: string,
  dbClient: DbOrTxClient = db
): Promise<void> {
  if (!(await orgHasPlanFeature(orgId, feature, dbClient))) {
    throw new AppError(message, ErrorCodes.UPGRADE_REQUIRED, 403, feature);
  }
}

/** Throws 403 UPGRADE_REQUIRED (field 'videoUpload') when the org's plan lacks video uploads. */
export async function assertVideoUploadPlan(orgId: string, dbClient: DbOrTxClient = db): Promise<void> {
  await assertOrgPlanFeature(orgId, PLAN_FEATURE.VIDEO_UPLOAD, 'Uploading videos requires a paid plan', dbClient);
}

/**
 * Throws 403 UPGRADE_REQUIRED (field 'scorm') unless the org is on Growth or above. Self-hosted deployments are
 * gated by their license instead.
 */
export async function assertOrgScormEnabled(orgId: string, dbClient: DbOrTxClient = db): Promise<void> {
  await assertOrgPlanFeature(orgId, PLAN_FEATURE.SCORM, 'SCORM packages require the Growth plan or higher', dbClient);
}

/**
 * Throws 403 UPGRADE_REQUIRED (field 'videoThumbnailRegeneration') unless the org is on Growth or above.
 * Self-hosted deployments are not plan-gated.
 */
export async function assertOrgThumbnailRegenerationEnabled(orgId: string, dbClient: DbOrTxClient = db): Promise<void> {
  await assertOrgPlanFeature(
    orgId,
    PLAN_FEATURE.VIDEO_THUMBNAIL_REGENERATION,
    'Regenerating video thumbnails requires the Growth plan or higher',
    dbClient
  );
}

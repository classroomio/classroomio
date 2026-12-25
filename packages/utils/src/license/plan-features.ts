import { PLAN } from '../plans/constants';
import { PLAN_FEATURE, hasPlanFeature } from '../plans/entitlements';
import { LICENSE_FEATURE, type LicenseFeatureId } from './constants';

type OrgPlan = {
  planName: string | null;
  isActive: boolean | null;
};

export function getActivePlanName(plans: OrgPlan[] | undefined | null): string | null {
  const activePlan = plans?.find((plan) => plan.isActive);

  return activePlan?.planName ?? null;
}

/**
 * Maps a cloud organization plan to dashboard license feature IDs.
 * Self-hosted instances use instance-level license keys instead.
 */
export function getLicenseFeaturesForPlan(planName: string | null | undefined): LicenseFeatureId[] {
  if (planName === PLAN.ENTERPRISE) {
    return Object.values(LICENSE_FEATURE);
  }

  const features: LicenseFeatureId[] = [];

  if (hasPlanFeature(planName, PLAN_FEATURE.CUSTOM_DOMAIN)) {
    features.push(LICENSE_FEATURE.CUSTOM_DOMAIN);
  }

  if (hasPlanFeature(planName, PLAN_FEATURE.CUSTOM_BRANDING)) {
    features.push(LICENSE_FEATURE.CUSTOM_BRANDING);
  }

  if (hasPlanFeature(planName, PLAN_FEATURE.SCORM)) {
    features.push(LICENSE_FEATURE.SCORM);
  }

  return features;
}

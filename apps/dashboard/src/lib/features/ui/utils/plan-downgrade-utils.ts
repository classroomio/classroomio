import {
  PLAN,
  PLAN_FEATURE,
  formatStorageBytes,
  getPlanLimit,
  hasPlanFeature,
  type OrgUsageLimits,
  type PlanFeature
} from '@cio/utils/plans';

export const DOWNGRADE_LIMIT_RESOURCES = [
  'students',
  'teamMembers',
  'courses',
  'templates',
  'academies',
  'storageBytes'
] as const;

export type DowngradeLimitResource = (typeof DOWNGRADE_LIMIT_RESOURCES)[number];

/** Features worth naming when a plan change takes them away, in the order the confirmation lists them. */
export const DOWNGRADE_FEATURES: PlanFeature[] = [
  PLAN_FEATURE.CUSTOM_DOMAIN,
  PLAN_FEATURE.REMOVE_BRANDING,
  PLAN_FEATURE.CUSTOM_BRANDING,
  PLAN_FEATURE.CERTIFICATES,
  PLAN_FEATURE.VERIFIABLE_CERTIFICATES,
  PLAN_FEATURE.ADVANCED_CERTIFICATION,
  PLAN_FEATURE.SCORM,
  PLAN_FEATURE.LEARNING_PATHS,
  PLAN_FEATURE.PUBLIC_API,
  PLAN_FEATURE.ADVANCED_ANALYTICS,
  PLAN_FEATURE.VIDEO_UPLOAD,
  PLAN_FEATURE.CUSTOM_STUDENT_EMAILS,
  PLAN_FEATURE.PAID_AI_MODELS,
  PLAN_FEATURE.CRM_INTEGRATION,
  PLAN_FEATURE.SSO,
  PLAN_FEATURE.AUDIT_LOGS,
  PLAN_FEATURE.SCIM
];

const PLAN_RANK: Record<string, number> = {
  [PLAN.BASIC]: 0,
  [PLAN.STARTER]: 1,
  [PLAN.EARLY_ADOPTER]: 1.5,
  [PLAN.GROWTH]: 2,
  [PLAN.SCALE]: 3,
  [PLAN.ENTERPRISE]: 4
};

export type DowngradeLimitOverage = {
  resource: DowngradeLimitResource;
  used: number;
  newLimit: number;
  usedLabel: string;
  newLimitLabel: string;
};

export type PlanDowngradeImpact = {
  overages: DowngradeLimitOverage[];
  lostFeatures: PlanFeature[];
  locksOrganizations: boolean;
};

export type DowngradeContext = {
  currentPlanName: string | null | undefined;
  provider: string | null | undefined;
  customerId: string | null | undefined;
  isAdmin: boolean;
  isSecondaryOrganization: boolean;
};

export type DowngradePath = 'none' | 'portal' | 'contact_support';

export const SUPPORT_EMAIL_LINK = 'mailto:help@classroomio.com';

function formatLimitValue(resource: DowngradeLimitResource, value: number): string {
  if (resource === 'storageBytes') return formatStorageBytes(value);

  return value.toLocaleString('en-US');
}

/** True when `targetPlanName` sits below `currentPlanName`; a missing current plan is Free. Unknown plans never are. */
export function isPlanDowngrade(currentPlanName: string | null | undefined, targetPlanName: string): boolean {
  const currentRank = PLAN_RANK[currentPlanName || PLAN.BASIC];
  const targetRank = PLAN_RANK[targetPlanName];

  if (currentRank === undefined || targetRank === undefined) return false;

  return targetRank < currentRank;
}

/**
 * What moving from `currentPlanName` to `targetPlanName` takes away: each metered resource whose current usage is above
 * the target plan's included limit, and the named features the current plan has and the target plan does not.
 */
export function getPlanDowngradeImpact(
  currentPlanName: string | null | undefined,
  targetPlanName: string,
  usage: OrgUsageLimits | null | undefined
): PlanDowngradeImpact {
  const overages = DOWNGRADE_LIMIT_RESOURCES.flatMap((resource) => {
    const used = usage?.[resource]?.used;
    if (used === undefined) return [];

    const newLimit = getPlanLimit(resource, targetPlanName);
    if (!Number.isFinite(newLimit) || used <= newLimit) return [];

    const usedLabel = formatLimitValue(resource, used);
    const newLimitLabel = formatLimitValue(resource, newLimit);

    return [{ resource, used, newLimit, usedLabel, newLimitLabel }];
  });
  const lostFeatures = DOWNGRADE_FEATURES.filter(
    (feature) => hasPlanFeature(currentPlanName, feature) && !hasPlanFeature(targetPlanName, feature)
  );
  const locksOrganizations = overages.some((overage) => overage.resource === 'academies');

  return { overages, lostFeatures, locksOrganizations };
}

/**
 * Whether the plan itself is a Polar subscription the billing portal can change or cancel. A plan granted by hand may
 * still have a Polar customer from an add-on, but cancelling that add-on in the portal leaves the plan unchanged.
 */
export function hasPolarPlanSubscription(context: Pick<DowngradeContext, 'provider' | 'customerId'>): boolean {
  return context.provider === 'polar' && Boolean(context.customerId);
}

/**
 * How an admin of a paid primary organization moves to a lower plan or to Free: through the Polar billing portal when
 * the plan is a Polar subscription. A plan granted by hand, or billed by another provider, is changed by ClassroomIO
 * support, even when the account bought add-ons in Polar. `none` means there is nothing to offer: the org is already
 * on Free, or the viewer cannot manage billing here.
 */
export function getDowngradePath(context: DowngradeContext): DowngradePath {
  if (!context.isAdmin || context.isSecondaryOrganization) return 'none';
  if (!context.currentPlanName || context.currentPlanName === PLAN.BASIC) return 'none';

  return hasPolarPlanSubscription(context) ? 'portal' : 'contact_support';
}

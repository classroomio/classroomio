import { formatStorageBytes, type OrgUsageLimits, type ResourceUsage } from '@cio/utils/plans';

export const BILLING_USAGE_RESOURCES = ['students', 'teamMembers', 'academies', 'storageBytes'] as const;

export type BillingUsageResource = (typeof BILLING_USAGE_RESOURCES)[number];

export type BillingUsageMeter = {
  resource: BillingUsageResource;
  used: number;
  limit: number | null;
  usedLabel: string;
  limitLabel: string | null;
  percent: number;
};

function toUsagePercent(usage: ResourceUsage): number {
  if (usage.limit === null) return 0;
  if (usage.limit <= 0) return 100;

  return Math.min(100, Math.round((usage.used / usage.limit) * 100));
}

function formatUsageValue(resource: BillingUsageResource, value: number): string {
  if (resource === 'storageBytes') return formatStorageBytes(value);

  return String(value);
}

/** Usage meters for the billing page, in display order, skipping resources the account payload left out. */
export function getBillingUsageMeters(limits: OrgUsageLimits | null | undefined): BillingUsageMeter[] {
  return BILLING_USAGE_RESOURCES.flatMap((resource) => {
    const usage = limits?.[resource];
    if (!usage) return [];
    if (resource === 'storageBytes' && usage.limit === 0 && usage.used === 0) return [];

    const usedLabel = formatUsageValue(resource, usage.used);
    const limitLabel = usage.limit === null ? null : formatUsageValue(resource, usage.limit);
    const percent = toUsagePercent(usage);

    return [{ resource, used: usage.used, limit: usage.limit, usedLabel, limitLabel, percent }];
  });
}

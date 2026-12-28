import { isResourceLimitReached, type OrgUsageLimits, type PlanLimitResource } from '@cio/utils/plans';

/** Ordered by priority: when several limits are reached, only the first one is shown. */
export const LIMIT_BANNER_RESOURCES = ['students', 'storageBytes'] as const satisfies readonly PlanLimitResource[];

export type LimitBannerResource = (typeof LIMIT_BANNER_RESOURCES)[number];

export const LIMIT_BANNER_COPY = {
  students: {
    message: 'limit_banner.students.message',
    action: 'limit_banner.students.action'
  },
  storageBytes: {
    message: 'limit_banner.storageBytes.message',
    action: 'limit_banner.storageBytes.action'
  }
} as const satisfies Record<LimitBannerResource, { message: string; action: string }>;

/** A limit of 0 means the plan does not include the resource, so it is locked rather than full. */
export function getLimitBannerResource(limits: OrgUsageLimits | undefined): LimitBannerResource | null {
  const reached = LIMIT_BANNER_RESOURCES.find((resource) => {
    const usage = limits?.[resource];

    return isResourceLimitReached(usage) && usage?.limit !== 0;
  });

  return reached ?? null;
}

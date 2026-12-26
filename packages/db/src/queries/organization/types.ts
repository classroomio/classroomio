import { TOrganization, TOrganizationPlan } from '@db/types';
import type { BillingInterval, OrgUsageLimits } from '@cio/utils/plans';

export type OrganizationPlan = Pick<TOrganizationPlan, 'planName' | 'isActive' | 'provider' | 'subscriptionId'> & {
  customerId: string | null;
  billingInterval?: BillingInterval | null;
};

export type OrganizationWithMemberAndPlans = TOrganization & {
  memberId?: number;
  roleId?: number;
  plans: OrganizationPlan[];
  limits?: OrgUsageLimits;
  paymentFailedAt?: string | null;
};

export type OrganizationWithPlans = TOrganization & {
  plans: OrganizationPlan[];
};

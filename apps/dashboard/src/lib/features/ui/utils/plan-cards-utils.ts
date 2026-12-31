import { FREE_PRICING_PLAN, PLAN } from '@cio/utils/plans';
import type { PlanData } from '@cio/ui/custom/pricing-card';

import type { UpgradePlanCard } from './upgrade-plan-utils';

export const FREE_PLAN_KEY = PLAN.BASIC;

export type FreePlanCard = PlanData & UpgradePlanCard;

/** The Free plan as a pricing card, built from the same copy the website shows. */
export function getFreePlanCard(): FreePlanCard {
  return {
    NAME: FREE_PRICING_PLAN.name,
    DESCRIPTION: FREE_PRICING_PLAN.description,
    PRICE: { CURRENCY: '$', MONTHLY: '0', YEARLY: '0', IS_PREMIUM: false },
    FEATURES: [FREE_PRICING_PLAN.learnersLabel, ...FREE_PRICING_PLAN.features.map((feature) => feature.text)],
    CTA: { DASHBOARD_LABEL: FREE_PRICING_PLAN.name, IS_DISABLED: true }
  };
}

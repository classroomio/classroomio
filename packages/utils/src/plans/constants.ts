export const PLAN = {
  BASIC: 'BASIC',
  EARLY_ADOPTER: 'EARLY_ADOPTER',
  STARTER: 'STARTER',
  GROWTH: 'GROWTH',
  SCALE: 'SCALE',
  ENTERPRISE: 'ENTERPRISE'
};

export const EARLY_ADOPTER_CLAIM_CHECKOUT_KIND = 'early_adopter_claim';

export const PLAN_NAMES = {
  [PLAN.BASIC]: 'Free',
  [PLAN.EARLY_ADOPTER]: 'Early Adopter',
  [PLAN.STARTER]: 'Starter',
  [PLAN.GROWTH]: 'Growth',
  [PLAN.SCALE]: 'Scale',
  [PLAN.ENTERPRISE]: 'Enterprise'
};

/** Maximum workspace-origin pages per user per org on the free plan. Lesson captures are excluded. */
export const BASIC_ORGANIZATION_KB_PAGE_LIMIT = 2;

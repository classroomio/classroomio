import { PLAN } from './constants';

export const SITE_PAID_PAGE_LIMIT = 50;

/**
 * Whether an org may use the paid Site Builder features: non-free themes, custom pages,
 * paid blocks and custom CSS. Self-hosted installs are ungated.
 */
export function canUseSitePaidFeatures(planName: string | null | undefined, isSelfHosted: boolean): boolean {
  if (isSelfHosted) return true;

  if (!planName || planName === PLAN.BASIC) return false;

  return planName === PLAN.EARLY_ADOPTER || planName === PLAN.ENTERPRISE;
}

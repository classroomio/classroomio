import { PLAN } from './constants';

/**
 * Whether an organization's plan includes Originality checks. Cloud requires Enterprise; a
 * self-hosted instance also needs the `plagiarism` license feature, checked separately.
 */
export function canUseIntegrity(planName: string | null | undefined): boolean {
  return planName === PLAN.ENTERPRISE;
}

import { PLAN } from './constants';

/**
 * Whether an organization's plan includes Originality checks. Cloud requires Enterprise; a
 * self-hosted instance also needs the `plagiarism` license feature, checked separately.
 */
export function canUseIntegrity(planName: string | null | undefined): boolean {
  return planName === PLAN.ENTERPRISE;
}

export const INTEGRITY_WEB_MAX_QUERIES_PER_CHECK = 8;
/** AI-credit units per web search call: Brave lists $5 per 1,000 requests, at the captions ratio of 6,000 units per cent. */
export const INTEGRITY_WEB_QUERY_COST_UNITS = 3_000;
export const INTEGRITY_WEB_SEARCH_COST_LABEL = 'integrity-web-search';

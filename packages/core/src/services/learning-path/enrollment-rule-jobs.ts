import type { TLearningPathEnrollmentRuleSyncPayload } from '@cio/jobs';

import { revokeRemovedEnrollmentRule, syncEnrollmentRules, type TEnrollmentRuleSyncResult } from './enrollment-rules';

/** Runs one enrollment-rule sync job: revokes a removed rule, or syncs the rules the filter names. */
export async function runEnrollmentRuleSync(
  payload: TLearningPathEnrollmentRuleSyncPayload
): Promise<TEnrollmentRuleSyncResult> {
  if (payload.removedRule) return revokeRemovedEnrollmentRule(payload.removedRule);

  return syncEnrollmentRules({
    ruleId: payload.ruleId,
    learningPathId: payload.learningPathId,
    cohortId: payload.cohortId,
    organizationId: payload.organizationId
  });
}

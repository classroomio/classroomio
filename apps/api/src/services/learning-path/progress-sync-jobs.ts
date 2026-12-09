export { scheduleLearningPathProgressSync } from '@cio/core/services/learning-path/progress-sync-jobs';

import { runEnrollmentRuleSync } from '@cio/core/services/learning-path/enrollment-rule-jobs';
import {
  enqueueLearningPathEnrollmentRuleSync,
  isRedisConfigured,
  type TLearningPathEnrollmentRuleSyncPayload
} from '@cio/jobs';

/**
 * Schedules an enrollment-rule sync after a group or membership change has committed: a rule
 * added or removed, a cohort member added or removed, an org student joining or leaving. Runs on
 * the maintenance worker when Redis is available, otherwise in this process. Never throws.
 */
export function scheduleEnrollmentRuleSync(payload: TLearningPathEnrollmentRuleSyncPayload): void {
  void (async () => {
    if (isRedisConfigured()) {
      try {
        await enqueueLearningPathEnrollmentRuleSync(payload);

        return;
      } catch (error) {
        console.error('enqueueLearningPathEnrollmentRuleSync failed, syncing in process', payload, error);
      }
    }

    try {
      await runEnrollmentRuleSync(payload);
    } catch (error) {
      console.error('runEnrollmentRuleSync failed', payload, error);
    }
  })();
}

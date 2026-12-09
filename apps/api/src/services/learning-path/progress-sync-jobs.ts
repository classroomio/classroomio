import { runEnrollmentRuleSync } from '@cio/core/services/learning-path/enrollment-rule-jobs';
import { syncLearningPathMembersProgress } from '@cio/core/services/learning-path/progress-sync';
import {
  enqueueLearningPathEnrollmentRuleSync,
  enqueueLearningPathProgressSync,
  isRedisConfigured,
  type TLearningPathEnrollmentRuleSyncPayload,
  type TLearningPathProgressSyncPayload
} from '@cio/jobs';

/**
 * Schedules a learning-path progress sync after a change has committed. Runs
 * on the maintenance worker when Redis is available, otherwise in this process
 * in the background, so installs without Redis still get completions and
 * certificates. Never throws: the change that triggered it is already saved.
 */
export function scheduleLearningPathProgressSync(payload: TLearningPathProgressSyncPayload): void {
  void (async () => {
    if (isRedisConfigured()) {
      try {
        await enqueueLearningPathProgressSync(payload);

        return;
      } catch (error) {
        console.error('enqueueLearningPathProgressSync failed, syncing in process', payload, error);
      }
    }

    try {
      await syncLearningPathMembersProgress(payload);
    } catch (error) {
      console.error('syncLearningPathMembersProgress failed', payload, error);
    }
  })();
}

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

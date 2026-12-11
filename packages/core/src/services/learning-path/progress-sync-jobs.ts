import { enqueueLearningPathProgressSync, isRedisConfigured, type TLearningPathProgressSyncPayload } from '@cio/jobs';
import { listPathIdsContainingCourse } from '@cio/db/queries/learning-path';

import { syncLearningPathMembersProgress } from './progress-sync';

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
 * Schedules a progress sync for every active learning path holding the course, after its publish
 * state changed and the change has committed. Publishing adds the course to what those paths'
 * learners see; unpublishing hides it, which can complete a path. Never throws.
 */
export function scheduleCoursePathsProgressSync(courseId: string): void {
  void (async () => {
    try {
      const pathIds = await listPathIdsContainingCourse(courseId);

      for (const pathId of pathIds) {
        scheduleLearningPathProgressSync({ pathId });
      }
    } catch (error) {
      console.error('scheduleCoursePathsProgressSync failed', { courseId }, error);
    }
  })();
}

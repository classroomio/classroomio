import {
  enqueueLearningPathProgressSync,
  isRedisConfigured,
  LEARNING_PATH_SYNC_DEBOUNCE_MS,
  LEARNING_PATH_SYNC_RETRY_DELAY_MS,
  type TLearningPathProgressSyncPayload
} from '@cio/jobs';
import { listPathIdsContainingCourse } from '@cio/db/queries/learning-path';

import { syncLearningPathMembersProgress } from './progress-sync';

const PATH_LOOKUP_ATTEMPTS = 3;
const PATH_LOOKUP_RETRY_DELAY_MS = 500;
const IN_PROCESS_SYNC_ATTEMPTS = 3;

const pendingInProcessPathSyncs = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * Syncs in this process. Members whose sync failed are synced again after
 * `LEARNING_PATH_SYNC_RETRY_DELAY_MS`, up to `IN_PROCESS_SYNC_ATTEMPTS` runs in all, as the worker
 * retries them.
 */
async function syncInProcess(payload: TLearningPathProgressSyncPayload, attempt = 1): Promise<void> {
  try {
    const { failedProfileIds } = await syncLearningPathMembersProgress(payload);

    if (failedProfileIds.length === 0) {
      return;
    }

    if (attempt >= IN_PROCESS_SYNC_ATTEMPTS) {
      console.error('syncLearningPathMembersProgress gave up on members', { ...payload, failedProfileIds });

      return;
    }

    const retryPayload = { pathId: payload.pathId, profileIds: failedProfileIds };
    const retryFailedMembers = () => void syncInProcess(retryPayload, attempt + 1);
    setTimeout(retryFailedMembers, LEARNING_PATH_SYNC_RETRY_DELAY_MS);
  } catch (error) {
    console.error('syncLearningPathMembersProgress failed', payload, error);
  }
}

/** Runs a whole-path sync once no other one has been scheduled for the path for the debounce window. */
function debounceInProcessPathSync(payload: TLearningPathProgressSyncPayload): void {
  const pendingTimer = pendingInProcessPathSyncs.get(payload.pathId);
  if (pendingTimer) {
    clearTimeout(pendingTimer);
  }

  const runSync = () => {
    pendingInProcessPathSyncs.delete(payload.pathId);
    void syncInProcess(payload);
  };
  const timer = setTimeout(runSync, LEARNING_PATH_SYNC_DEBOUNCE_MS);

  pendingInProcessPathSyncs.set(payload.pathId, timer);
}

/**
 * Schedules a learning-path progress sync after a change has committed. Runs
 * on the maintenance worker when Redis is available, otherwise in this process
 * in the background, so installs without Redis still get completions and
 * certificates. A sync of the whole path (no `profileIds`) is debounced per
 * path either way. Never throws: the change that triggered it is already saved.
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

    if (payload.profileIds) {
      await syncInProcess(payload);

      return;
    }

    debounceInProcessPathSync(payload);
  })();
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function listPathIdsContainingCourseWithRetry(courseId: string): Promise<string[]> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await listPathIdsContainingCourse(courseId);
    } catch (error) {
      if (attempt >= PATH_LOOKUP_ATTEMPTS) {
        throw error;
      }

      await wait(PATH_LOOKUP_RETRY_DELAY_MS * attempt);
    }
  }
}

/**
 * Schedules a progress sync for every active learning path holding the course, after its publish
 * state changed and the change has committed. Publishing adds the course to what those paths'
 * learners see; unpublishing hides it, which can complete a path. Retries the path lookup a few
 * times before giving up with a log. Never throws.
 */
export function scheduleCoursePathsProgressSync(courseId: string): void {
  void (async () => {
    try {
      const pathIds = await listPathIdsContainingCourseWithRetry(courseId);

      for (const pathId of pathIds) {
        scheduleLearningPathProgressSync({ pathId });
      }
    } catch (error) {
      console.error('scheduleCoursePathsProgressSync failed', { courseId }, error);
    }
  })();
}

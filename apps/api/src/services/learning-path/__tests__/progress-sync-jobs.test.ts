import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  isRedisConfigured: vi.fn(),
  enqueueLearningPathProgressSync: vi.fn(),
  syncLearningPathMembersProgress: vi.fn(),
  listPathIdsContainingCourse: vi.fn(),
  queueAdd: vi.fn()
}));

vi.mock('../../../../../../packages/jobs/dist/queues/factories.js', () => ({
  getQueue: () => ({ add: mocks.queueAdd })
}));

vi.mock('@cio/jobs', () => ({
  isRedisConfigured: mocks.isRedisConfigured,
  enqueueLearningPathProgressSync: mocks.enqueueLearningPathProgressSync,
  LEARNING_PATH_SYNC_DEBOUNCE_MS: 5_000,
  LEARNING_PATH_SYNC_RETRY_DELAY_MS: 60_000
}));

vi.mock('@cio/core/services/learning-path/progress-sync', () => ({
  syncLearningPathMembersProgress: mocks.syncLearningPathMembersProgress
}));

vi.mock('@cio/db/queries/learning-path', () => ({
  listPathIdsContainingCourse: mocks.listPathIdsContainingCourse
}));

import { scheduleCoursePathsProgressSync } from '@cio/core/services/learning-path/progress-sync-jobs';
import { scheduleLearningPathProgressSync } from '../progress-sync-jobs';

const payload = { pathId: '11111111-1111-1111-1111-111111111111', profileIds: ['profile-1'] };

describe('scheduleLearningPathProgressSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.enqueueLearningPathProgressSync.mockResolvedValue('job-1');
    mocks.syncLearningPathMembersProgress.mockResolvedValue({ synced: 1, failed: 0, failedProfileIds: [] });
  });

  it('hands the sync to the worker when Redis is configured', async () => {
    mocks.isRedisConfigured.mockReturnValue(true);

    scheduleLearningPathProgressSync(payload);

    await vi.waitFor(() => expect(mocks.enqueueLearningPathProgressSync).toHaveBeenCalledWith(payload));
    expect(mocks.syncLearningPathMembersProgress).not.toHaveBeenCalled();
  });

  it('syncs in process when Redis is not configured', async () => {
    mocks.isRedisConfigured.mockReturnValue(false);

    scheduleLearningPathProgressSync(payload);

    await vi.waitFor(() => expect(mocks.syncLearningPathMembersProgress).toHaveBeenCalledWith(payload));
    expect(mocks.enqueueLearningPathProgressSync).not.toHaveBeenCalled();
  });

  it('falls back to syncing in process when the enqueue fails', async () => {
    mocks.isRedisConfigured.mockReturnValue(true);
    mocks.enqueueLearningPathProgressSync.mockRejectedValue(new Error('redis down'));

    scheduleLearningPathProgressSync(payload);

    await vi.waitFor(() => expect(mocks.syncLearningPathMembersProgress).toHaveBeenCalledWith(payload));
  });

  it('never throws, even when the fallback sync fails', async () => {
    mocks.isRedisConfigured.mockReturnValue(false);
    mocks.syncLearningPathMembersProgress.mockRejectedValue(new Error('db down'));

    expect(() => scheduleLearningPathProgressSync(payload)).not.toThrow();
    await vi.waitFor(() => expect(mocks.syncLearningPathMembersProgress).toHaveBeenCalled());
  });

  it('hands a whole-path sync to the worker as is, which debounces it', async () => {
    mocks.isRedisConfigured.mockReturnValue(true);

    scheduleLearningPathProgressSync({ pathId: 'path-a' });

    await vi.waitFor(() => expect(mocks.enqueueLearningPathProgressSync).toHaveBeenCalledWith({ pathId: 'path-a' }));
  });

  describe('without Redis', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      mocks.isRedisConfigured.mockReturnValue(false);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('runs a burst of whole-path syncs for one path once, after the burst settles', async () => {
      scheduleLearningPathProgressSync({ pathId: 'path-a' });
      await vi.advanceTimersByTimeAsync(3_000);
      scheduleLearningPathProgressSync({ pathId: 'path-a' });
      await vi.advanceTimersByTimeAsync(3_000);
      scheduleLearningPathProgressSync({ pathId: 'path-b' });

      expect(mocks.syncLearningPathMembersProgress).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(5_000);

      expect(mocks.syncLearningPathMembersProgress).toHaveBeenCalledTimes(2);
      expect(mocks.syncLearningPathMembersProgress).toHaveBeenCalledWith({ pathId: 'path-a' });
      expect(mocks.syncLearningPathMembersProgress).toHaveBeenCalledWith({ pathId: 'path-b' });
    });

    it('runs a later whole-path sync of the same path again once the first has run', async () => {
      scheduleLearningPathProgressSync({ pathId: 'path-a' });
      await vi.advanceTimersByTimeAsync(5_000);
      scheduleLearningPathProgressSync({ pathId: 'path-a' });
      await vi.advanceTimersByTimeAsync(5_000);

      expect(mocks.syncLearningPathMembersProgress).toHaveBeenCalledTimes(2);
    });

    it('syncs the members that failed again after the retry delay, three runs in all', async () => {
      mocks.syncLearningPathMembersProgress.mockResolvedValue({
        synced: 1,
        failed: 1,
        failedProfileIds: ['profile-2']
      });
      const retryPayload = { pathId: 'path-a', profileIds: ['profile-2'] };

      scheduleLearningPathProgressSync({ pathId: 'path-a' });
      await vi.advanceTimersByTimeAsync(5_000);

      expect(mocks.syncLearningPathMembersProgress).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(60_000);

      expect(mocks.syncLearningPathMembersProgress).toHaveBeenCalledTimes(2);
      expect(mocks.syncLearningPathMembersProgress).toHaveBeenLastCalledWith(retryPayload);

      await vi.advanceTimersByTimeAsync(120_000);

      expect(mocks.syncLearningPathMembersProgress).toHaveBeenCalledTimes(3);
    });

    it('syncs named members at once', async () => {
      scheduleLearningPathProgressSync(payload);
      await vi.advanceTimersByTimeAsync(0);

      expect(mocks.syncLearningPathMembersProgress).toHaveBeenCalledWith(payload);
    });
  });
});

describe('scheduleCoursePathsProgressSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isRedisConfigured.mockReturnValue(true);
    mocks.enqueueLearningPathProgressSync.mockResolvedValue('job-1');
  });

  it('schedules a whole-path sync for every path that holds the course', async () => {
    mocks.listPathIdsContainingCourse.mockResolvedValue(['path-a', 'path-b']);

    scheduleCoursePathsProgressSync('course-1');

    await vi.waitFor(() => expect(mocks.enqueueLearningPathProgressSync).toHaveBeenCalledTimes(2));
    expect(mocks.listPathIdsContainingCourse).toHaveBeenCalledWith('course-1');
    expect(mocks.enqueueLearningPathProgressSync).toHaveBeenCalledWith({ pathId: 'path-a' });
    expect(mocks.enqueueLearningPathProgressSync).toHaveBeenCalledWith({ pathId: 'path-b' });
  });

  it('retries the path lookup before scheduling', async () => {
    vi.useFakeTimers();
    mocks.listPathIdsContainingCourse.mockRejectedValueOnce(new Error('db blip')).mockResolvedValue(['path-a']);

    scheduleCoursePathsProgressSync('course-1');
    await vi.advanceTimersByTimeAsync(1_000);

    expect(mocks.listPathIdsContainingCourse).toHaveBeenCalledTimes(2);
    expect(mocks.enqueueLearningPathProgressSync).toHaveBeenCalledWith({ pathId: 'path-a' });
    vi.useRealTimers();
  });

  it('never throws when the paths cannot be listed, giving up after three attempts', async () => {
    vi.useFakeTimers();
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.listPathIdsContainingCourse.mockRejectedValue(new Error('db down'));

    expect(() => scheduleCoursePathsProgressSync('course-1')).not.toThrow();
    await vi.advanceTimersByTimeAsync(5_000);

    expect(mocks.listPathIdsContainingCourse).toHaveBeenCalledTimes(3);
    expect(mocks.enqueueLearningPathProgressSync).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith(
      'scheduleCoursePathsProgressSync failed',
      { courseId: 'course-1' },
      expect.any(Error)
    );
    vi.useRealTimers();
  });
});

describe('enqueueLearningPathProgressSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.queueAdd.mockResolvedValue({ id: 'job-1' });
  });

  async function loadEnqueue() {
    const jobs = await vi.importActual<typeof import('@cio/jobs')>('@cio/jobs');

    return jobs.enqueueLearningPathProgressSync;
  }

  it('debounces a whole-path sync under the path dedup id', async () => {
    const enqueue = await loadEnqueue();

    await enqueue({ pathId: 'path-a' });

    expect(mocks.queueAdd.mock.calls[0][2]).toMatchObject({
      deduplication: { id: 'learning-path-progress-sync_path-a', replace: true, keepLastIfActive: true }
    });
  });

  it('enqueues a retry of given members as its own job, with the requested delay', async () => {
    const enqueue = await loadEnqueue();

    await enqueue({ pathId: 'path-a', profileIds: ['broken'] }, { delay: 60_000 });

    const options = mocks.queueAdd.mock.calls[0][2];
    expect(options.deduplication).toBeUndefined();
    expect(options.delay).toBe(60_000);
  });
});

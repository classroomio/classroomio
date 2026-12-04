import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { latestGet, retryPost, snackbarError } = vi.hoisted(() => ({
  latestGet: vi.fn(),
  retryPost: vi.fn(),
  snackbarError: vi.fn()
}));

vi.mock('$features/ui/snackbar/store', () => ({
  snackbar: { error: snackbarError, info: vi.fn(), success: vi.fn() }
}));

vi.mock('$lib/utils/services/api', () => ({
  BaseApi: class {
    async execute({
      requestFn,
      onSuccess,
      onError
    }: {
      requestFn: () => Promise<{ status: number; json: () => Promise<unknown> }>;
      onSuccess?: (result: unknown) => void;
      onError?: (error: { message: string; status: number }) => void;
    }) {
      const response = await requestFn();
      const result = (await response.json()) as { success: boolean; error?: string };
      if (!result.success) {
        onError?.({ message: result.error ?? '', status: response.status });

        return undefined;
      }

      onSuccess?.(result);

      return result;
    }
  },
  classroomio: {
    organization: {
      'course-build': {
        latest: { $get: latestGet },
        retry: { $post: retryPost }
      }
    }
  }
}));

import { COURSE_BUILD_POLL_INTERVAL_MS } from '../utils/course-build-utils';
import { courseBuildApi } from './course-build.svelte';

function respond(status: number, body: unknown) {
  return Promise.resolve({ status, json: () => Promise.resolve(body) });
}

function summary(status: string) {
  return { id: `build-${status}`, status, stage: 'read', sources: [], courses: [], gateReason: null };
}

async function flush() {
  for (let index = 0; index < 10; index++) await Promise.resolve();
}

describe('courseBuildApi.retry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    latestGet.mockReset();
    retryPost.mockReset();
    snackbarError.mockReset();
    courseBuildApi.stopWatching();
    courseBuildApi.latest = null;
  });

  afterEach(() => {
    courseBuildApi.stopWatching();
    vi.useRealTimers();
  });

  it('keeps reloading the new build after a successful retry until it ends', async () => {
    retryPost.mockImplementation(() => respond(200, { success: true, data: { id: 'b2' } }));
    latestGet
      .mockImplementationOnce(() => respond(200, { success: true, data: summary('RUNNING') }))
      .mockImplementationOnce(() => respond(200, { success: true, data: summary('RUNNING') }))
      .mockImplementation(() => respond(200, { success: true, data: summary('COMPLETED') }));

    expect(await courseBuildApi.retry()).toBe(true);
    await flush();
    expect(latestGet).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(COURSE_BUILD_POLL_INTERVAL_MS);
    expect(latestGet).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(COURSE_BUILD_POLL_INTERVAL_MS);
    expect(latestGet).toHaveBeenCalledTimes(3);
    expect(courseBuildApi.latest?.status).toBe('COMPLETED');

    await vi.advanceTimersByTimeAsync(COURSE_BUILD_POLL_INTERVAL_MS * 3);
    expect(latestGet).toHaveBeenCalledTimes(3);
  });

  it('watches the build another tab started when the retry conflicts, without an error', async () => {
    retryPost.mockImplementation(() => respond(409, { success: false, error: 'The latest build is still running' }));
    latestGet.mockImplementation(() => respond(200, { success: true, data: summary('RUNNING') }));

    expect(await courseBuildApi.retry()).toBe(false);
    await flush();

    expect(snackbarError).not.toHaveBeenCalled();
    expect(courseBuildApi.latest?.status).toBe('RUNNING');

    await vi.advanceTimersByTimeAsync(COURSE_BUILD_POLL_INTERVAL_MS);
    expect(latestGet).toHaveBeenCalledTimes(2);
  });

  it('shows an error and does not poll when the retry fails otherwise', async () => {
    retryPost.mockImplementation(() => respond(500, { success: false, error: 'boom' }));

    expect(await courseBuildApi.retry()).toBe(false);
    await flush();

    expect(snackbarError).toHaveBeenCalledWith('course_build.try_again_failed');
    expect(latestGet).not.toHaveBeenCalled();
  });

  it('ignores a second click while the first retry is in flight', async () => {
    let finish: () => void = () => {};
    retryPost.mockImplementation(
      () =>
        new Promise((done) => {
          finish = () => done({ status: 200, json: () => Promise.resolve({ success: true, data: { id: 'b2' } }) });
        })
    );
    latestGet.mockImplementation(() => respond(200, { success: true, data: summary('COMPLETED') }));

    const first = courseBuildApi.retry();
    expect(await courseBuildApi.retry()).toBe(false);
    finish();

    expect(await first).toBe(true);
    expect(retryPost).toHaveBeenCalledTimes(1);
  });

  it('does not start polling when the card stopped watching while the retry was in flight', async () => {
    let finish: () => void = () => {};
    retryPost.mockImplementation(
      () =>
        new Promise((done) => {
          finish = () => done({ status: 200, json: () => Promise.resolve({ success: true, data: { id: 'b2' } }) });
        })
    );
    latestGet.mockImplementation(() => respond(200, { success: true, data: summary('RUNNING') }));

    const retrying = courseBuildApi.retry();
    courseBuildApi.stopWatching();
    finish();

    expect(await retrying).toBe(true);
    await vi.advanceTimersByTimeAsync(COURSE_BUILD_POLL_INTERVAL_MS * 2);
    expect(latestGet).not.toHaveBeenCalled();
  });

  it('keeps a single poll when watching restarts', async () => {
    latestGet.mockImplementation(() => respond(200, { success: true, data: summary('RUNNING') }));

    courseBuildApi.watchLatest();
    courseBuildApi.watchLatest();
    await flush();
    latestGet.mockClear();

    await vi.advanceTimersByTimeAsync(COURSE_BUILD_POLL_INTERVAL_MS);
    expect(latestGet).toHaveBeenCalledTimes(1);
  });
});

describe('courseBuildApi.watchLatest', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    latestGet.mockReset();
    courseBuildApi.stopWatching();
  });

  afterEach(() => {
    courseBuildApi.stopWatching();
    vi.useRealTimers();
  });

  it('drops a response from a poll that was replaced', async () => {
    let finishStale: () => void = () => {};
    latestGet
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            finishStale = () =>
              done({ status: 200, json: () => Promise.resolve({ success: true, data: summary('RUNNING') }) });
          })
      )
      .mockImplementation(() => respond(200, { success: true, data: summary('COMPLETED') }));

    courseBuildApi.watchLatest();
    courseBuildApi.watchLatest();
    await flush();
    expect(courseBuildApi.latest?.status).toBe('COMPLETED');

    finishStale();
    await flush();
    expect(courseBuildApi.latest?.status).toBe('COMPLETED');
  });

  it('tries a failed read again instead of stopping', async () => {
    latestGet
      .mockImplementationOnce(() => respond(500, { success: false, error: 'boom' }))
      .mockImplementation(() => respond(200, { success: true, data: summary('RUNNING') }));

    courseBuildApi.watchLatest();
    await flush();
    expect(courseBuildApi.latest).toBeNull();

    await vi.advanceTimersByTimeAsync(COURSE_BUILD_POLL_INTERVAL_MS);
    expect(latestGet).toHaveBeenCalledTimes(2);
    expect(courseBuildApi.latest?.status).toBe('RUNNING');
  });

  it('forgets the loaded build when watching stops', async () => {
    latestGet.mockImplementation(() => respond(200, { success: true, data: summary('COMPLETED') }));

    courseBuildApi.watchLatest();
    await flush();
    expect(courseBuildApi.latest?.status).toBe('COMPLETED');

    courseBuildApi.stopWatching();
    expect(courseBuildApi.latest).toBeNull();
  });
});

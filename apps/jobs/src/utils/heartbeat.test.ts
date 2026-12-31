import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { withHeartbeat } from './heartbeat';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });

  return { promise, resolve, reject };
}

describe('withHeartbeat', () => {
  it('beats on every interval while the work runs and stops once it resolves', async () => {
    const work = deferred<string>();
    const beat = vi.fn().mockResolvedValue(undefined);

    const running = withHeartbeat(() => work.promise, beat, 1_000);
    await vi.advanceTimersByTimeAsync(3_500);
    expect(beat).toHaveBeenCalledTimes(3);

    work.resolve('done');
    await expect(running).resolves.toBe('done');

    await vi.advanceTimersByTimeAsync(5_000);
    expect(beat).toHaveBeenCalledTimes(3);
  });

  it('stops beating when the work rejects', async () => {
    const work = deferred<string>();
    const beat = vi.fn().mockResolvedValue(undefined);

    const running = withHeartbeat(() => work.promise, beat, 1_000);
    work.reject(new Error('Request timed out.'));
    await expect(running).rejects.toThrow('Request timed out.');

    await vi.advanceTimersByTimeAsync(5_000);
    expect(beat).not.toHaveBeenCalled();
  });

  it('reports a failed beat without failing the work', async () => {
    const work = deferred<string>();
    const beatError = new Error('db down');
    const beat = vi.fn().mockRejectedValue(beatError);
    const onBeatError = vi.fn();

    const running = withHeartbeat(() => work.promise, beat, 1_000, onBeatError);
    await vi.advanceTimersByTimeAsync(1_000);
    work.resolve('done');

    await expect(running).resolves.toBe('done');
    expect(onBeatError).toHaveBeenCalledWith(beatError);
  });
});
